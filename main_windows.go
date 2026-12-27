// Raid Consumables Calculator: a small Windows app that prices raid
// consumables for World of Warcraft Forever from your own Auctionator scan.
package main

import (
	"context"
	"embed"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

//go:embed all:frontend
var embedded embed.FS

// App holds the functions the page can call.
type App struct {
	ctx   context.Context
	scans Scans
}

// FindScans searches the usual install folders, and folder first if it is set.
func (a *App) FindScans(folder string) []Scan {
	return a.scans.Find(append([]string{folder}, wowRoots()...))
}

// ScanModified returns when a found scan was last saved.
func (a *App) ScanModified(path string) (int64, error) { return a.scans.Modified(path) }

// ReadScan returns a found scan. The page receives it as base64.
func (a *App) ReadScan(path string) ([]byte, error) { return a.scans.Read(path) }

// ChooseFolder asks for the World of Warcraft folder. Empty means cancelled.
func (a *App) ChooseFolder() (string, error) {
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{Title: "Choose your World of Warcraft folder"})
}

func main() {
	assets, err := fs.Sub(embedded, "frontend")
	if err != nil {
		panic(err)
	}
	data := ""
	if dir, err := os.UserCacheDir(); err == nil { // %LocalAppData%
		data = filepath.Join(dir, "RaidConsumablesCalculator")
	}
	app := &App{}
	err = wails.Run(&options.App{
		Title:     "Raid Consumables Calculator",
		Width:     1280,
		Height:    900,
		MinWidth:  420,
		MinHeight: 480,
		// Matches the page, so the window doesn't flash white while it loads.
		BackgroundColour: options.NewRGB(0x17, 0x13, 0x0f),
		AssetServer:      &assetserver.Options{Assets: assets},
		OnStartup:        func(ctx context.Context) { app.ctx = ctx },
		Bind:             []any{app},
		DragAndDrop:      &options.DragAndDrop{DisableWebViewDrop: true},
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId: "raid-consumables-calculator-7c1f",
			OnSecondInstanceLaunch: func(options.SecondInstanceData) {
				runtime.WindowUnminimise(app.ctx)
				runtime.Show(app.ctx)
			},
		},
		Windows: &windows.Options{WebviewUserDataPath: data, IsZoomControlEnabled: true},
	})
	if err != nil {
		println(err.Error())
		os.Exit(1)
	}
}
