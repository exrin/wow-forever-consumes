#!/usr/bin/env python3
"""Rebuild the app page and the website from the source page.

usage: python tools/sync-page.py path/to/consumables-calculator.html

Writes frontend/index.html for the Windows app, with frontend/desktop.js in
place of the parts that touch the computer, and docs/index.html for GitHub
Pages, where people pick their scan file themselves. Every replacement must
match, so a source change that breaks one stops here instead of shipping.
"""
import pathlib
import re
import shutil
import sys

root = pathlib.Path(__file__).resolve().parent.parent
RELEASE = "https://github.com/exrin/wow-forever-consumes/releases/latest"
html = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")


def sub(pattern, new, flags=re.S):
    global html
    html, n = re.subn(pattern, lambda m: new, html, flags=flags)
    if n != 1:
        sys.exit(f"expected one match, got {n}: {pattern}")


sub(r'<meta name="claude:search"[^>]*>\n', "")
sub(r'<script type="application/json" id="claude-artifacts-manifest">.*?</script>\n', "")
sub(r'<link rel="preconnect" href="https://fonts\.googleapis\.com">\n', "")
sub(r'<link href="https://fonts\.googleapis\.com[^>]*>', '<link rel="stylesheet" href="fonts/fonts.css">')
sub(r",\.\.\.\(window\.claude\?\.hot\?\.data\|\|\{\}\)", "")
sub(r"window\.claude\?\.hot\?\.snapshot\?\.\(\(\)=>S\);\n", "")
sub(r"addEventListener\('claude:export'.*?\}\);\n", "")
shared = html


def save(folder):
    left = re.findall(r".{30}claude.{30}", html, re.I)
    if left:
        sys.exit(f"{folder} still mentions Claude: {left}")
    out = root / folder / "index.html"
    out.parent.mkdir(exist_ok=True)
    out.write_text(html, encoding="utf-8", newline="\n")
    print(f"wrote {out} ({len(html)} characters)")


# The Windows app
sub(r"Your prices stay in this browser\.", "Your prices stay on this computer.")
sub(r"Checking whether this window can read your WoW folder…", "Looking for your scan…")
sub(r'<button id="install" hidden>Install as app</button>', "")
sub(r'<button id="findBtn" class="on" hidden>Find my scan files</button>',
    '<button id="findBtn">Search again</button><button id="chooseBtn">Choose WoW folder</button>')
sub(r'<div id="pathWrap" hidden>.*?</div>\n', "")
sub(r"let DK=null,files=\[\].*?(?=renderPrices\(\);all\(\);\n\}\n</script>)",
    (root / "frontend" / "desktop.js").read_text(encoding="utf-8"))
save("frontend")

# The website
html = shared
summary = "Work out what your WoW Forever raid consumables cost to craft or buy, using prices from your own Auctionator scan."
sub(r"<title>", f'''<meta name="description" content="{summary}">
<meta property="og:title" content="Raid consumables calculator">
<meta property="og:description" content="{summary}">
<title>''')
sub(r"(?<=shopping list for raid night\.)</p>",
    f'</p>\n<p>On Windows, you can also <a href="{RELEASE}">download the app</a>. It finds your scan and loads new ones by itself.</p>')
sub(r"\.foot a\{", ".foot a,.top a{")
sub(r'<div id="auto".*?</div></div>\n(?=<label for="file">)', "")
sub(r"Or pick the file yourself", "Pick your Auctionator.lua")
sub(r"let DK=null,files=\[\].*?(?=renderPrices\(\);all\(\);\n\}\n</script>)", "")
save("docs")
shutil.copytree(root / "frontend" / "fonts", root / "docs" / "fonts", dirs_exist_ok=True)
(root / "docs" / ".nojekyll").touch()
