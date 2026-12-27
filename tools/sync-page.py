#!/usr/bin/env python3
"""Rebuild frontend/index.html from the web version of the calculator.

usage: python tools/sync-page.py path/to/consumables-calculator.html

The catalog, recipes and layout come from the web page. This swaps the parts
that touch the computer for frontend/desktop.js. Every replacement must match,
so a change to the web page that breaks one stops here instead of shipping.
"""
import pathlib
import re
import sys

out = pathlib.Path(__file__).resolve().parent.parent / "frontend" / "index.html"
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
sub(r"Your prices stay in this browser\.", "Your prices stay on this computer.")
sub(r"Load your own scan below", "Load your own scan above")
sub(r"or send Claude this whole message\.", "or share this whole message with whoever gave you the app.")
sub(r"Checking whether this window can read your WoW folder…", "Looking for your scan…")
sub(r'<button id="install" hidden>Install as app</button>', "")
sub(r'<button id="findBtn" class="on" hidden>Find my scan files</button>',
    '<button id="findBtn">Search again</button><button id="chooseBtn">Choose WoW folder</button>')
sub(r'<div id="pathWrap" hidden>.*?</div>\n', "")
# The apply button remembers which file and realm it used, for automatic updates.
sub(r"if\(files\.length\)\{S\.scanPath=.*?;save\(\)\}\}\);", "applied()});")
sub(r"let DK=null,files=\[\].*?(?=renderPrices\(\);all\(\);\n\}\n</script>)",
    (out.parent / "desktop.js").read_text(encoding="utf-8"))
left = re.findall(r".{30}claude.{30}", html, re.I)
if left:
    sys.exit(f"still mentions Claude: {left}")
out.write_text(html, encoding="utf-8", newline="\n")
print(f"wrote {out} ({len(html)} characters)")
