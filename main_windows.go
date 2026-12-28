// Small Windows apps for World of Warcraft Forever that read your own
// Auctionator scan. The crafting build tag picks the AFK Crafting Calculator
// (variant_crafting.go). Without it you get the Raid Consumables Calculator.
package main

import (
	"context"
	"os"
	"path/filepath"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// App holds the functions the page can call.
type App struct {
	ctx    context.Context
	scans  Scans
	market Market
}

// FindScans searches the usual install folders, and folder first if it is set.
func (a *App) FindScans(folder string) []Scan {
	return a.scans.Find(append([]string{folder}, wowRoots()...))
}

// ScanModified returns when a found scan was last saved.
func (a *App) ScanModified(path string) (int64, error) { return a.scans.Modified(path) }

// ReadScan returns a found scan. The page receives it as base64.
func (a *App) ReadScan(path string) ([]byte, error) { return a.scans.Read(path) }

// ReadTSM returns the TradeSkillMaster data saved next to a found scan.
func (a *App) ReadTSM(path string) ([]byte, error) { return a.scans.ReadTSM(path) }

// ReadMarket returns one of TradeSkillMaster's public price files.
func (a *App) ReadMarket(path string) ([]byte, error) { return a.market.Read(path) }

// ChooseFolder asks for the World of Warcraft folder. Empty means cancelled.
func (a *App) ChooseFolder() (string, error) {
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{Title: "Choose your World of Warcraft folder"})
}

func main() {
	data := ""
	if dir, err := os.UserCacheDir(); err == nil { // %LocalAppData%
		data = filepath.Join(dir, dataFolder)
	}
	app := &App{market: Market{Dir: filepath.Join(data, "tsm"), Site: marketSite}}
	err := wails.Run(&options.App{
		Title:     appTitle,
		Width:     1280,
		Height:    900,
		MinWidth:  420,
		MinHeight: 480,
		// Matches the page, so the window doesn't flash white while it loads.
		BackgroundColour: options.NewRGB(0x17, 0x13, 0x0f),
		AssetServer:      assets(),
		OnStartup:        func(ctx context.Context) { app.ctx = ctx },
		Bind:             []any{app},
		DragAndDrop:      &options.DragAndDrop{DisableWebViewDrop: true},
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId: instanceID,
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
