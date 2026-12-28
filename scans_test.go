package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func write(t *testing.T, root, flavor, account, body string, age time.Duration) string {
	t.Helper()
	dir := filepath.Join(root, flavor, "WTF", "Account", account, "SavedVariables")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	p := filepath.Join(dir, "Auctionator.lua")
	if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	when := time.Now().Add(-age)
	if err := os.Chtimes(p, when, when); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestFindPrefersForeverThenNewest(t *testing.T) {
	root := filepath.Join(t.TempDir(), "Games [SSD]", "World of Warcraft")
	write(t, root, "_retail_", "ONE", "r", 0)
	old := write(t, root, "_forever_", "ONE", "a", 2*time.Hour)
	newer := write(t, root, "_forever_", "TWO", "b", time.Hour)

	var s Scans
	got := s.Find([]string{root, root, filepath.Join(root, "missing")})
	if len(got) != 3 || got[0].Path != newer || got[1].Path != old {
		t.Fatalf("wrong order or duplicates: %+v", got)
	}
	if got[0].Label != "Auctionator, forever, TWO" {
		t.Fatalf("label = %q", got[0].Label)
	}
}

func TestFindFromInsideTheGameFolder(t *testing.T) {
	root := t.TempDir()
	p := write(t, root, "_forever_", "ONE", "a", 0)
	for _, start := range []string{filepath.Join(root, "_forever_"), filepath.Dir(p), `"` + root + `"`} {
		var s Scans
		if got := s.Find([]string{start}); len(got) != 1 {
			t.Errorf("from %s found %d scans", start, len(got))
		}
	}
}

func TestReadOnlyFilesTheSearchFound(t *testing.T) {
	root := t.TempDir()
	p := write(t, root, "_forever_", "ONE", "\x00\xffbytes", 0)
	var s Scans
	if _, err := s.Read(p); err == nil {
		t.Error("read a file before it was found")
	}
	s.Find([]string{root})
	b, err := s.Read(p)
	if err != nil || string(b) != "\x00\xffbytes" {
		t.Errorf("Read = %q, %v", b, err)
	}
	other := filepath.Join(root, "secret.txt")
	os.WriteFile(other, []byte("x"), 0o644)
	if _, err := s.Read(other); err == nil {
		t.Error("read a file outside the search results")
	}
}

func TestReadTSMNeedsAFoundScan(t *testing.T) {
	root := t.TempDir()
	p := write(t, root, "_forever_", "ONE", "a", 0)
	if err := os.WriteFile(filepath.Join(filepath.Dir(p), "TradeSkillMaster.lua"), []byte("tsm"), 0o644); err != nil {
		t.Fatal(err)
	}
	var s Scans
	if _, err := s.ReadTSM(p); err == nil {
		t.Error("read a file before the search")
	}
	s.Find([]string{root})
	if b, err := s.ReadTSM(p); err != nil || string(b) != "tsm" {
		t.Errorf("got %q, %v", b, err)
	}
}
