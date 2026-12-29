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

## AFK Crafting Calculator

A second app from the same scan. It ranks engineering and alchemy crafts by gold per hour, counting the craft time, the auction house cut and the time to make parts such as blasting powder. Use it at **https://exrin.github.io/wow-forever-consumes/crafting/**, or get `AFKCraftingCalculator.exe` from the [latest release](https://github.com/exrin/wow-forever-consumes/releases/latest).

For US PvE Horde it needs no scan. Prices load by themselves, and it plans around buying each material at the average of its daily lows and selling at the average of the daily highs over the last 7 days. It shows how many days each price was reached and which hours are usually best. The `prices` workflow collects those prices every hour from [Forever AH](https://forever-ah.com/api/) with `tools/prices.mjs` and keeps them on the `prices` branch. On any other auction house, load your own scan.

It also shows the upfront gold each craft needs, and limits its estimate to what you can afford, what is for sale and how many are likely to sell. Sales figures are [pricing data from TradeSkillMaster](https://tradeskillmaster.com/public-data). The app downloads them. On the website you download the files yourself and pick them.

If you have TradeSkillMaster, it also reads `TradeSkillMaster.lua` for your skill and known recipes. Open each profession window once with TSM on, then `/reload`. Without TSM, set your skill and tick your recipes by hand.

The recipes are in `docs/crafting/data.js`. It leaves out recipes that make something you can't trade, and a few whose craft time couldn't be read. Transmutes are capped by their cooldown and shown as an extra next to the best craft.

## What it touches

- The apps read `Auctionator.lua` from your game's `SavedVariables` folders, and the crafting one also reads `TradeSkillMaster.lua`. They never write to the game folder.
- Your prices and lists are kept in `%LocalAppData%\RaidConsumablesCalculator` or `%LocalAppData%\AFKCraftingCalculator`. Delete that folder to reset the app.
- The apps' own code doesn't upload anything or check for updates. The crafting app downloads price files from `public-data.tradeskillmaster.com` and `raw.githubusercontent.com`. Links open in your normal browser.

Sample prices are only used until a scan is loaded. After that, anything your scan has no price for is marked, and you can type one in. Recipes were checked against Wowhead's WoW Forever pages in December 2026.

## Build

With Go installed, on Windows, macOS or Linux:

```
go run github.com/tc-hib/go-winres@v0.3.3 make --arch amd64
GOOS=windows GOARCH=amd64 go build -tags desktop,production -trimpath -ldflags "-H windowsgui -s -w" -o RaidConsumablesCalculator.exe .
```

For the crafting app, add `--in winres/crafting/winres.json` to the first command, and use `-tags desktop,production,crafting` and `-o AFKCraftingCalculator.exe` in the second. Its page is `docs/crafting/`, shared by the app and the website. Run its tests with `node --test tests/*.test.js`.

For the consumables calculator, `frontend/index.html` (the app) and `docs/index.html` (the website) are generated from one source page by `tools/sync-page.py`. Edit `frontend/desktop.js` for the desktop parts.

To publish a version, create a release on GitHub with a new tag such as `v1.0.1`. GitHub then builds both apps, tests them and attaches them to that release.

This is a fan project. It is not affiliated with Blizzard Entertainment, Wowhead or Auctionator.
