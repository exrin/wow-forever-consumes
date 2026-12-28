//go:build windows && crafting

package main

import (
	"embed"
	"io/fs"
	"net/http"

	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

const (
	appTitle   = "AFK Crafting Calculator"
	dataFolder = "AFKCraftingCalculator"
	instanceID = "afk-crafting-calculator-52d8"
)

// The app and the website share one page.
//
//go:embed docs/crafting docs/fonts
var embedded embed.FS

func assets() *assetserver.Options {
	docs, err := fs.Sub(embedded, "docs")
	if err != nil {
		panic(err)
	}
	page, err := fs.Sub(docs, "crafting")
	if err != nil {
		panic(err)
	}
	// The page's ../fonts lands on /fonts, which is outside its own folder.
	return &assetserver.Options{Assets: page, Handler: http.FileServerFS(docs)}
}
