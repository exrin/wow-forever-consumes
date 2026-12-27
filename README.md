# Raid Consumables Calculator

A small Windows app for World of Warcraft Forever. It works out what your raid consumables cost to craft or buy, using prices from your own Auctionator scan.

Use it in your browser at **https://exrin.github.io/wow-forever-consumes/**, where you pick your scan file yourself, or get the Windows app, which finds your scan and loads new ones by itself.

## Install the Windows app

1. Download `RaidConsumablesCalculator.exe` from the [latest release](https://github.com/exrin/wow-forever-consumes/releases/latest).
2. Open it. There is nothing to install, so keep it wherever you like.
3. Windows may say "Windows protected your PC", because the app isn't signed with a paid certificate. Click **More info**, then **Run anyway**.

It needs Windows 10 or 11, 64-bit. If Microsoft's WebView2 is missing, the app offers to get it. Most PCs already have it.

## Use

1. Scan the auction house with the [Auctionator](https://www.curseforge.com/wow/addons/auctionator) addon, then type `/reload` so the game saves the scan.
2. Open the app and pick your role. It looks for your scan in the usual places. If it can't find it, click **Choose WoW folder**.
3. Your scan loads by itself. If you play on more than one realm, check that the right one is picked.

New scans load by themselves within about 15 seconds of a `/reload` or logging out, or the next time you open the app.

## What it touches

- It reads `Auctionator.lua` from your game's `SavedVariables` folders. It never writes to the game folder.
- Your prices and lists are kept in `%LocalAppData%\RaidConsumablesCalculator`. Delete that folder to reset the app.
- The app's own code doesn't upload anything or check for updates. Links open in your normal browser.

Sample prices are only used until a scan is loaded. After that, anything your scan has no price for is marked, and you can type one in. Recipes were checked against Wowhead's WoW Forever pages in December 2026.

## Build

With Go installed, on Windows, macOS or Linux:

```
go run github.com/tc-hib/go-winres@v0.3.3 make --arch amd64
GOOS=windows GOARCH=amd64 go build -tags desktop,production -trimpath -ldflags "-H windowsgui -s -w" -o RaidConsumablesCalculator.exe .
```

`frontend/index.html` (the app) and `docs/index.html` (the website) are generated from one source page by `tools/sync-page.py`. Edit `frontend/desktop.js` for the desktop parts.

To publish a version, create a release on GitHub with a new tag such as `v1.0.1`. GitHub then builds the app, tests it and attaches it to that release.

This is a fan project. It is not affiliated with Blizzard Entertainment, Wowhead or Auctionator.
