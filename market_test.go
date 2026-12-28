package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestMarketKeepsACopy(t *testing.T) {
	asked, unchanged, down := 0, 0, false
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked++
		if down {
			http.Error(w, "down", http.StatusBadGateway)
			return
		}
		if r.Header.Get("If-None-Match") == `"one"` {
			unchanged++
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Header().Set("ETag", `"one"`)
		_, _ = w.Write([]byte("itemId,name\n1,A\n"))
	}))
	defer srv.Close()
	m := Market{Dir: filepath.Join(t.TempDir(), "tsm"), Site: srv.URL + "/"}
	read := func() {
		t.Helper()
		if b, err := m.Read("us/region"); err != nil || string(b) != "itemId,name\n1,A\n" {
			t.Fatalf("got %q, %v", b, err)
		}
	}
	expire := func() {
		old := time.Now().Add(-marketRecheck * 2)
		if err := os.Chtimes(filepath.Join(m.Dir, "us-region.csv.etag"), old, old); err != nil {
			t.Fatal(err)
		}
	}
	read()
	read()
	if asked != 1 {
		t.Errorf("asked %d times, want 1", asked)
	}
	expire()
	read()
	read()
	if asked != 2 || unchanged != 1 {
		t.Errorf("asked %d times, %d unchanged", asked, unchanged)
	}
	down = true
	expire()
	read()
	if _, err := m.Read("us/realm/pvp-horde"); err == nil {
		t.Error("no error without a copy")
	}
	if _, err := m.Read("../secrets"); err == nil {
		t.Error("read an unknown path")
	}
}
