package main

import (
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

// wowRoots lists the places World of Warcraft is usually installed.
func wowRoots() []string {
	var out []string
	add := func(path, key, value string) {
		k, err := registry.OpenKey(registry.LOCAL_MACHINE, path+`\`+key, registry.QUERY_VALUE)
		if err != nil {
			return
		}
		defer k.Close()
		if v, _, err := k.GetStringValue(value); err == nil && v != "" {
			v = filepath.Clean(v)
			// The registry can name one version's folder. Search all of them.
			if flavorDir.MatchString(filepath.Base(v)) {
				v = filepath.Dir(v)
			}
			out = append(out, v)
		}
	}
	for _, soft := range []string{`SOFTWARE\WOW6432Node`, `SOFTWARE`} {
		add(soft+`\Blizzard Entertainment`, "World of Warcraft", "InstallPath")
		uninstall := soft + `\Microsoft\Windows\CurrentVersion\Uninstall`
		k, err := registry.OpenKey(registry.LOCAL_MACHINE, uninstall, registry.ENUMERATE_SUB_KEYS)
		if err != nil {
			continue
		}
		names, _ := k.ReadSubKeyNames(-1)
		k.Close()
		for _, n := range names {
			if strings.HasPrefix(n, "World of Warcraft") {
				add(uninstall, n, "InstallLocation")
			}
		}
	}
	mask, _ := windows.GetLogicalDrives()
	for i := 0; i < 26; i++ {
		if mask&(1<<i) == 0 {
			continue
		}
		drive := string(rune('A'+i)) + `:\`
		p, _ := windows.UTF16PtrFromString(drive)
		// Skip network and card reader drives, which can be slow to answer.
		if windows.GetDriveType(p) != windows.DRIVE_FIXED {
			continue
		}
		for _, d := range []string{"", "Program Files (x86)", "Program Files", "Games", "Blizzard", "Battle.net"} {
			out = append(out, filepath.Join(drive, d, "World of Warcraft"))
		}
	}
	return out
}
