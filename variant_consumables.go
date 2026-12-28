//go:build windows && !crafting

package main

import (
	"embed"
	"io/fs"

	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

const (
	appTitle   = "Raid Consumables Calculator"
	dataFolder = "RaidConsumablesCalculator"
	instanceID = "raid-consumables-calculator-7c1f"
)

//go:embed all:frontend
var embedded embed.FS

func assets() *assetserver.Options {
	page, err := fs.Sub(embedded, "frontend")
	if err != nil {
		panic(err)
	}
	return &assetserver.Options{Assets: page}
}
