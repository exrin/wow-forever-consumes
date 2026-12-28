package main

import (
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
)

// Scan is one Auctionator.lua found on this computer.
type Scan struct {
	Path     string `json:"path"`
	Label    string `json:"label"`
	Modified int64  `json:"modified"` // Unix milliseconds
}

// maxScanBytes is far above any real Auctionator file.
const maxScanBytes = 256 << 20

var flavorDir = regexp.MustCompile(`^_\w+_$`)

// Scans finds and reads Auctionator price scans. It only reads files that its
// own search found, and never writes to the game folder.
type Scans struct {
	mu    sync.Mutex
	known map[string]bool
}

// Find looks for scans under each root. A root can be the World of Warcraft
// folder or anything inside it, such as _forever_ or SavedVariables.
func (s *Scans) Find(roots []string) []Scan {
	out := []Scan{}
	seen := map[string]bool{}
	for _, root := range roots {
		for _, flavor := range flavorDirs(root) {
			files, _ := filepath.Glob(filepath.Join(globEscape(flavor), "WTF", "Account", "*", "SavedVariables", "Auctionator.lua"))
			for _, p := range files {
				key := strings.ToLower(p)
				st, err := os.Stat(p)
				if err != nil || !st.Mode().IsRegular() || seen[key] {
					continue
				}
				seen[key] = true
				account := filepath.Base(filepath.Dir(filepath.Dir(p)))
				game := strings.ReplaceAll(strings.Trim(filepath.Base(flavor), "_"), "_", " ")
				out = append(out, Scan{Path: p, Label: "Auctionator, " + game + ", " + account, Modified: st.ModTime().UnixMilli()})
			}
		}
	}
	// WoW Forever first, because other versions of the game have other prices.
	sort.SliceStable(out, func(i, j int) bool {
		a, b := isForever(out[i].Path), isForever(out[j].Path)
		if a != b {
			return a
		}
		return out[i].Modified > out[j].Modified
	})
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.known == nil {
		s.known = map[string]bool{}
	}
	for _, f := range out {
		s.known[f.Path] = true
	}
	return out
}

// Modified returns when the scan was last saved, in Unix milliseconds.
func (s *Scans) Modified(path string) (int64, error) {
	if !s.isKnown(path) {
		return 0, errors.New("that file wasn't found by the search")
	}
	st, err := os.Stat(path)
	if err != nil {
		return 0, err
	}
	return st.ModTime().UnixMilli(), nil
}

// Read returns the raw bytes. Auctionator packs binary data into the file, so
// it must not be treated as text.
func (s *Scans) Read(path string) ([]byte, error) {
	if !s.isKnown(path) {
		return nil, errors.New("that file wasn't found by the search")
	}
	st, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if st.Size() > maxScanBytes {
		return nil, errors.New("the file is too large to be a price scan")
	}
	return os.ReadFile(path)
}

// ReadTSM returns the TradeSkillMaster.lua saved next to a found scan. It lists
// the recipes each character knows.
func (s *Scans) ReadTSM(path string) ([]byte, error) {
	if !s.isKnown(path) {
		return nil, errors.New("that file wasn't found by the search")
	}
	path = filepath.Join(filepath.Dir(path), "TradeSkillMaster.lua")
	st, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if st.Size() > maxScanBytes {
		return nil, errors.New("the file is too large")
	}
	return os.ReadFile(path)
}

func (s *Scans) isKnown(path string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.known[path]
}

func isForever(path string) bool {
	return strings.Contains(strings.ToLower(filepath.ToSlash(path)), "/_forever_/")
}

// flavorDirs returns the game version folders (_forever_, _retail_, ...) in
// root, or the one that root is inside.
func flavorDirs(root string) []string {
	root = strings.Trim(strings.TrimSpace(root), `"`)
	if root == "" {
		return nil
	}
	root = filepath.Clean(root)
	for p := root; ; p = filepath.Dir(p) {
		if flavorDir.MatchString(filepath.Base(p)) {
			return []string{p}
		}
		if filepath.Dir(p) == p {
			break
		}
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		return nil
	}
	var out []string
	for _, e := range entries {
		if flavorDir.MatchString(e.Name()) {
			out = append(out, filepath.Join(root, e.Name()))
		}
	}
	return out
}

// globEscape stops characters in a folder name from acting as a pattern.
// Windows paths have no escape character, so wrap them in a class instead.
func globEscape(p string) string {
	return strings.ReplaceAll(p, "[", "[[]")
}
