package main

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const (
	marketSite = "https://public-data.tradeskillmaster.com/forever/"
	// TSM asks for at most one download per update. Realm files change every
	// few hours, so don't even ask more often than this.
	marketRecheck  = 3 * time.Hour
	maxMarketBytes = 32 << 20
)

var marketPath = regexp.MustCompile(`^(us|eu)/(region|realm/(normal|pvp)-(horde|alliance))$`)

// Market downloads TradeSkillMaster's free price files and keeps a copy.
type Market struct {
	Dir  string
	Site string
}

// Read returns one CSV file, such as "us/region" or "us/realm/pvp-horde".
// When TSM can't be reached it returns the last copy.
func (m Market) Read(path string) ([]byte, error) {
	if !marketPath.MatchString(path) {
		return nil, errors.New("unknown price file")
	}
	file := filepath.Join(m.Dir, strings.ReplaceAll(path, "/", "-")+".csv")
	tag := file + ".etag" // its modified time is when TSM was last asked
	saved, savedErr := os.ReadFile(file)
	st, err := os.Stat(tag)
	if savedErr == nil && err == nil && time.Since(st.ModTime()) < marketRecheck {
		return saved, nil
	}
	body, etag, err := m.download(path, tag, savedErr == nil)
	if err != nil {
		if savedErr == nil {
			return saved, nil
		}
		return nil, err
	}
	if body == nil { // unchanged
		now := time.Now()
		_ = os.Chtimes(tag, now, now)
		return saved, nil
	}
	// A failed save only means downloading again next time.
	if os.MkdirAll(m.Dir, 0o755) == nil && os.WriteFile(file, body, 0o644) == nil {
		_ = os.WriteFile(tag, []byte(etag), 0o644)
	}
	return body, nil
}

// download returns a nil body when the saved copy is still current.
func (m Market) download(path, tag string, haveCopy bool) ([]byte, string, error) {
	req, err := http.NewRequest(http.MethodGet, m.Site+path+"/items.csv", nil)
	if err != nil {
		return nil, "", err
	}
	if old, err := os.ReadFile(tag); err == nil && haveCopy && len(old) > 0 {
		req.Header.Set("If-None-Match", string(old))
	}
	client := http.Client{Timeout: 30 * time.Second}
	res, err := client.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusNotModified {
		return nil, "", nil
	}
	if res.StatusCode != http.StatusOK {
		return nil, "", fmt.Errorf("TSM answered %s", res.Status)
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, maxMarketBytes))
	if err != nil {
		return nil, "", err
	}
	if !strings.HasPrefix(string(body), "itemId,") {
		return nil, "", errors.New("TSM's price file has changed format")
	}
	return body, res.Header.Get("ETag"), nil
}
