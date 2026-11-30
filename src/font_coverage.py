"""Record which characters the website's Chinese fonts cover, so a test can check every page offline.

    python3 -I src/font_coverage.py    # rewrites ref/fonts/*.ranges (needs the network)

The site sets Chinese in LXGW WenKai: the Traditional-standard cut (LXGW WenKai TC, Google Fonts) on the English and
Traditional pages, and the mainland-standard cut (LXGW WenKai, the lxgw-wenkai-webfont package on jsDelivr) first on
the Simplified pages, so 即 and 真 don't draw as 卽 and 眞 there. Both are served in slices by unicode-range; a
character outside every slice falls back to a system font, so tests/test_site.py fails on any. (The pages ask Google
Fonts for a subset of just the characters they show, src/i18n.py's font links; a subset holds only what the font
covers, so this record still says what can be drawn.)
"""

import os
import re
import subprocess

FONTS = {
    "lxgw-wenkai-tc": ["https://fonts.googleapis.com/css2?family=LXGW+WenKai+TC:wght@400;700&display=swap"],
    "lxgw-wenkai": ["https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/lxgwwenkai-regular.css",
                    "https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/lxgwwenkai-bold.css"],
}
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/130 Safari/537.36"  # gets woff2 slices

def coverage(urls):
    spans = {}
    for url in urls:
        css = subprocess.run(["curl", "-s", "--max-time", "30", "-A", UA, url], capture_output=True,
                             check=True).stdout.decode()
        for block in css.split("@font-face")[1:]:
            weight = re.search(r"font-weight:\s*(\d+)", block).group(1)
            for part in re.search(r"unicode-range:\s*([^;}]+)", block).group(1).split(","):
                a, _, b = part.strip()[2:].partition("-")
                spans.setdefault(weight, set()).update(range(int(a, 16), int(b or a, 16) + 1))
    return sorted(spans["400"] & spans["700"])  # what both weights cover


for name, urls in FONTS.items():
    common = coverage(urls)
    ranges, start = [], common[0]
    for prev, cur in zip(common, common[1:] + [None]):
        if cur != prev + 1:
            ranges.append("%X-%X" % (start, prev) if prev != start else "%X" % start)
            start = cur
    out = os.path.join(os.getcwd(), "ref", "fonts", name + ".ranges")
    with open(out, "w") as fh:
        fh.write("# %s, both weights: the code points it covers (src/font_coverage.py)\n" % name)
        fh.write("\n".join(ranges) + "\n")
    print("%-15s %d code points in %d ranges" % (name, len(common), len(ranges)))
