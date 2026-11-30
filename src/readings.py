"""Look up readings before they go into data/set.json: Unihan (kMandarin, kCantonese) and CUHK's 粵語審音配詞字庫.

    just readings 甲骨文     # or: python3 -I src/readings.py 甲骨文 金文

Every reading the set prints or the site shows is checked against two sources (ref/sayings-and-talk.md); this
prints both for each character so the comparison is quick. Needs the network; not part of CI. Compounds can carry
Cantonese changed tones (變調) that per-character readings don't show, so check whole words in words.hk as well.
"""

import re
import subprocess
import sys
import urllib.parse

UNIHAN = "https://www.unicode.org/cgi-bin/GetUnihanData.pl?codepoint=%X"
CUHK = "https://humanum.arts.cuhk.edu.hk/Lexis/lexi-can/search.php?q=%s"


def fetch(url, encoding="utf-8"):
    # curl, not urllib: in-process sockets are sandboxed in some of the environments this runs in
    raw = subprocess.run(["curl", "-s", "--max-time", "20", url], capture_output=True, check=False).stdout
    return raw.decode(encoding, errors="replace")


def unihan(ch):
    page = fetch(UNIHAN % ord(ch))
    out = {}
    for key in ("kMandarin", "kCantonese"):  # the value is the <code> in the cell after the key's
        m = re.search(key + r"</a>\s*</td>\s*<td[^>]*>\s*<code>([^<]+)</code>", page)
        out[key] = m.group(1).strip() if m else "?"
    return out


def cuhk(ch):
    try:
        q = urllib.parse.quote(ch.encode("big5"))
    except UnicodeEncodeError:
        return "not in Big5"
    page = fetch(CUHK % q, encoding="big5")
    return " ".join(dict.fromkeys(re.findall(r"sound\.php\?s=([a-z]+[1-6])", page))) or "?"  # one link per reading


if __name__ == "__main__":
    chars = [c for arg in sys.argv[1:] for c in arg if not c.isspace()]
    if not chars:
        sys.exit(__doc__)
    for ch in dict.fromkeys(chars):
        u = unihan(ch)
        print("%s  U+%04X  Mandarin %-10s Cantonese %-14s CUHK %s"
              % (ch, ord(ch), u["kMandarin"], u["kCantonese"], cuhk(ch)))
