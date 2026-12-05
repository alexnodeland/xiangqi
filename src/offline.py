"""Play offline: each language's service worker (docs/sw.js for English, docs/<language>/sw.js for the others), written
from src/sw.js with the list of files that language's Play loads and a hash of the build.

src/i18n.py build() calls workers() last, with the pages, modules and sheets as they will be served, so
`just i18n-check` holds every worker to the build, never a hand-kept list or version. The list is worked out from Play's
page and its offline page (offline.html) in that language: what the page links (stylesheets, scripts, icons, the
manifest, the fonts it preloads and its first-screen faces), what each stylesheet names (its language's sheet's every
face), what each script imports, starts (the engine's worker) or fetches by an address written out, and what a few
build at run time (COMPUTED); then the manifest's icons and the Hear clips data/audio.json lists. What Play never loads
is left out (NEVER). The 3D board (three.js and its decoder from jsDelivr, the models, the tops' forms) is no part of
the list: the worker keeps it once it is seen (MODELS, TOPS, the import map's release), ~7 MB most never ask for.

tests/test_offline.py holds the list (every file Play loads is in it, by a reading of its own; nothing listed is
missing), tests/offline.test.mjs the worker, `just offline-check` the whole in a browser."""

import hashlib
import json
import os
import posixpath
import re
from urllib.parse import urljoin, urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
TEMPLATE = os.path.join(HERE, "sw.js")
SLOT = "const SITE = /* src/offline.py writes this language's build here */ {};"
ORIGIN = "https://site.invalid/"  # a stand-in for the site's address, to resolve the pages' and modules' own
ENTRIES = ["play.html", "offline.html"]  # the pages the worker keeps: network first, the copy offline
# addresses a script builds as it runs, which a reading of its text can't see
COMPUTED = {"js/design.js": ["data/studio.json", "data/bambu-pla.json"]}  # load(): "data/" + f, for each
# named by a file Play loads, but never loaded on Play (each with why)
NEVER = {"js/renders.js": "terms.js imports it only on a page that marks a picture data-render, and Play marks none",
         "img/story/": "the landing page's story stage (site.css's masks for its posters)"}
# a directory whose name is its version: its files never change, so the worker takes them as stamped
VERSIONED = ("vendor/",)
# the 3D board's files Play loads (js/play3d.js: the board and each side's seven pieces; js/tops3d.js: the forms of a
# set of tops other than the oldest; js/script3d.js: the board's face in a chosen script), kept by the worker once
# seen; three.js's release is the import map's
KINDS = ["general", "advisor", "elephant", "horse", "chariot", "canon", "soldier"]
MODELS = ["models/board.glb"] + ["models/%s-%s.glb" % (s, k) for s in ("red", "black") for k in KINDS]
TOPS = "models/tops"
SCRIPTS = "models/script"  # js/script3d.js: the board's face in a script the reader chose, <script>-board.json
EXT = r"json|svg|js|css|woff2|png|jpg|webp|mp3|ogg|webmanifest"


def digest(data):
    """src/i18n.py's: the first 10 hex digits of the sha-256, what the worker checks each file against."""
    return hashlib.sha256(data.encode("utf-8") if isinstance(data, str) else data).hexdigest()[:10]


def served(docs, outputs, path):
    """A file of the site (its path from the root, no query) as it will be served: this build's output, or the disk."""
    full = os.path.join(docs, *path.split("/"))
    if full in outputs:
        return outputs[full]
    with open(full, "rb") as f:
        return f.read()


def text(data):
    return data if isinstance(data, str) else data.decode("utf-8")


def site_path(url):
    """A resolved address on the site: its path from the root with its query (no fragment), or None if elsewhere."""
    if not url.startswith(ORIGIN):
        return None
    s = urlsplit(url)
    return s.path[1:] + ("?" + s.query if s.query else "")


def never(path):
    return any(path.startswith(k) for k in NEVER)


def strip_line_comments(js):
    """A script without its line comments (the ones written "// " after a space or at a line's start)."""
    return re.sub(r"(?m)(^|\s)//\s.*$", r"\1", js)


def refs_html(html, url):
    """The site's files a page names: links, scripts, images, a <use>'s sheet, the fonts its inline scripts and styles
    name; and the import map's addresses (another origin's, for RUNTIME)."""
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(html, "html.parser")
    base = urljoin(url, soup.base["href"]) if soup.base and soup.base.get("href") else url
    found, elsewhere = [], []
    keep_rel = {"stylesheet", "preload", "icon", "apple-touch-icon", "manifest", "modulepreload"}
    for el in soup.find_all(["link", "script", "img", "source", "use", "image", "audio", "video"]):
        if el.name == "link":
            if keep_rel & set(el.get("rel") or []) and el.get("href"):
                found.append(el["href"])
        elif el.name == "script":
            if el.get("src"):
                found.append(el["src"])
            elif el.get("type") == "importmap":
                elsewhere += list(json.loads(el.string)["imports"].values())
            elif el.string:
                found += [m.group(2) for m in re.finditer(r"""(["'])((?:\.\./)?(?:fonts|js|css|data|img)/[^"']+)\1""",
                                                           el.string)]
        else:
            for a in ("src", "href", "poster"):
                if el.get(a):
                    found.append(el[a])
    for style in soup.find_all("style"):
        found += refs_css_urls(style.string or "")
    return [urljoin(base, f).split("#")[0] for f in found], elsewhere


def refs_css_urls(css):
    """The addresses a stylesheet names by url(), its data: images (which can hold a url() of their own) left out."""
    css = re.sub(r"\"data:[^\"]*\"|'data:[^']*'", '""', css)
    return [m.group(2) for m in re.finditer(r"""url\(\s*(['"]?)([^'")]+)\1\s*\)""", css)
            if not m.group(2).startswith(("data:", "#", "http:", "https:"))]


def refs_js(js, url, path):
    """The site's files a script names by an address: its imports (static and dynamic) and its worker, relative to it;
    what it fetches from the site's root (ROOT + "data/…", `${ROOT}data/…`); a directory it joins file names to
    (importScripts(DIR + "file.js")); and COMPUTED's."""
    js = strip_line_comments(js)
    relative = r"""(["'`])(\.{1,2}/[^"'`\s]+?\.m?js(?:\?v=[0-9a-f]+)?)\1"""
    found = [urljoin(url, m.group(2)) for m in re.finditer(relative, js)]
    root = r"(?:data|fonts|img|audio|css|js|vendor)/[^\"'`\s$]+?\.(?:%s)(?:\?v=[0-9a-f]+)?" % EXT
    found += [urljoin(ORIGIN, m.group(2)) for m in re.finditer(r"""(["'])(%s)\1""" % root, js)]
    found += [urljoin(ORIGIN, m.group(1)) for m in re.finditer(r"\$\{[\w.()]+\}(%s)`" % root, js)]
    for name, d in re.findall(r"""\bconst (\w+) = "(\.{1,2}/[^"]*/)";""", js):
        found += [urljoin(urljoin(url, d), f) for f in re.findall(r"\b%s \+ \"([^\"]+)\"" % name, js)]
    found += [urljoin(ORIGIN, f) for f in COMPUTED.get(path, [])]
    return found


def crawl(docs, outputs, d):
    """Every file of the site Play in language d (its directory, "" for English) can load, by its path from the root and
    query, and the other origin's addresses its import map names."""
    here = (d + "/") if d else ""
    todo = [urljoin(ORIGIN, here + e) for e in ENTRIES]
    seen, elsewhere = set(), set()
    while todo:
        url = todo.pop()
        path = site_path(url)
        if path is None or path in seen or never(path):
            continue
        seen.add(path)
        bare = path.split("?")[0]
        data = served(docs, outputs, bare)
        if bare.endswith(".html"):
            refs, other = refs_html(text(data), url)
            elsewhere.update(other)
        elif bare.endswith(".css"):
            refs = [urljoin(url, u) for u in refs_css_urls(text(data))]
        elif bare.endswith(".js"):
            refs = refs_js(text(data), url, bare)
        elif bare.endswith(".webmanifest"):
            refs = [urljoin(url, i["src"]) for i in json.loads(text(data)).get("icons", [])]
        elif bare == "data/audio.json":  # Hear's clips: the ones cleared to play (js/terms.js clipOf())
            clips = json.loads(text(data)).get("yue", {}).values()
            refs = [urljoin(ORIGIN, c[k]) for c in clips if c.get("use") for k in ("ogg", "mp3")]
        else:
            refs = []
        todo += [r for r in refs if site_path(r) is not None]
    return seen, elsewhere


def prefix(urls):
    """The release an import map's addresses share (three.js's, pinned), to its last /."""
    urls = sorted(urls)
    if not urls:
        return []
    common = os.path.commonprefix(urls)
    return [common[:common.rindex("/") + 1]]


def build_site(docs, outputs, d, langs):
    """The worker's SITE for language d: its build, its files with their hashes, its pages, the 3D board's files."""
    here = d or "."
    rel = lambda p: posixpath.relpath(p.split("?")[0], here) + ("?" + p.split("?", 1)[1] if "?" in p else "")
    paths, elsewhere = crawl(docs, outputs, d)
    files = [[rel(p), digest(served(docs, outputs, p.split("?")[0])),
              1 if re.search(r"[?&]v=", p) or p.startswith(VERSIONED) else 0] for p in sorted(paths)]
    forms = sorted(f for f in os.listdir(os.path.join(docs, TOPS)) if f.endswith(".json"))
    runtime = [[rel(m), digest(served(docs, outputs, m))] for m in MODELS]
    runtime += [[rel("%s/%s?v=%s" % (TOPS, f, h)), h] for f in forms
                for h in [digest(served(docs, outputs, "%s/%s" % (TOPS, f)))]]
    boards = sorted(f for f in os.listdir(os.path.join(docs, SCRIPTS)) if f.endswith("-board.json"))
    runtime += [[rel("%s/%s?v=%s" % (SCRIPTS, f, h)), h] for f in boards
                for h in [digest(served(docs, outputs, "%s/%s" % (SCRIPTS, f)))]]
    site = {"name": d or "en", "pages": [rel((d + "/" if d else "") + e) for e in ENTRIES],
            "offline": rel((d + "/" if d else "") + "offline.html"), "files": files, "runtime": runtime,
            "cdn": prefix(elsewhere), "others": [] if d else [x + "/" for x in langs]}
    return site


def worker(site, template):
    """sw.js: src/sw.js with the build in its slot, each file on a line of its own (a change reads as one line)."""
    body = json.dumps({k: v for k, v in site.items() if k not in ("files", "runtime")}, ensure_ascii=False)
    build = digest(template + json.dumps(site, sort_keys=True))
    lines = lambda xs: "[\n" + ",\n".join("  " + json.dumps(x, ensure_ascii=False) for x in xs) + "]"
    slot = ('const SITE = {"build": "%s", %s,\n "files": %s,\n "runtime": %s};'
            % (build, body[1:-1], lines(site["files"]), lines(site["runtime"])))
    if SLOT not in template:
        raise SystemExit("src/sw.js has lost its SITE slot")
    head = "// Written by src/offline.py from src/sw.js and this language's Play: edit those, then run `just i18n`.\n"
    return head + template.replace(SLOT, slot)


def workers(docs, outputs, langs):
    """{path: text} for each language's sw.js (langs: the generated languages' directories)."""
    template = open(TEMPLATE, encoding="utf-8").read()
    out = {}
    for d in [""] + list(langs):
        out[os.path.join(docs, d, "sw.js")] = worker(build_site(docs, outputs, d, langs), template)
    return out
