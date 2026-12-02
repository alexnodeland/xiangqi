"""The cards' recordings (data/audio.json) for the site: each Lingua Libre file from Wikimedia Commons, checked against
its sha1, cut to the word and sent out as Ogg Opus (32 kbit/s) and MP3 (48 kbit/s, for a browser that can't play the
Ogg), into docs/audio/yue/; and docs/data/audio.json, which js/terms.js reads to give a card's Cantonese line the
speaker's voice where there is one.

    just audio        # or: python3 -I src/audio.py

The originals are cached in out/audio/ (only the files the manifest names, from upload.wikimedia.org: the WAV, or where
Commons wouldn't serve it, its own MP3 transcode, each checked against the sha1 recorded for it); the outputs are
checked in, so CI needs neither the network nor ffmpeg. A clip plays on the cards once its risk is "low" or Alex has
heard it and set "verified" (data/audio.json's _about); the rest are bundled, waiting for his ear.
"""

import hashlib
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = os.path.join(ROOT, "data", "audio.json")
CACHE = os.path.join(ROOT, "out", "audio")
OUT = os.path.join(ROOT, "docs", "audio")
SITE = os.path.join(ROOT, "docs", "data", "audio.json")
UA = "xiangqi-site-audio/0.1 (static site build script)"
# the word alone: lead and tail silence cut (a little kept), the level evened, mono
FILTER = ("silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.06,areverse,"
          "silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.12,areverse,loudnorm=I=-18:TP=-2:LRA=11")


def name(word):
    """A clip's file name from its characters' code points: 帥 is 5e25, 將軍 5c07-8ecd."""
    return "-".join("%x" % ord(c) for c in word)


def usable(e):
    """A clip plays on the cards once Alex has heard it, or, until then, where its characters have no other reading
    the speaker could have given (risk "low")."""
    return e["verified"] is True or e["risk"] == "low"


def fetch(e):
    path = os.path.join(CACHE, e["sha1"] + os.path.splitext(e["url"])[1])  # the original WAV, or Commons' MP3 of it
    if not (os.path.exists(path) and sha1(path) == e["sha1"]):
        assert e["url"].startswith("https://upload.wikimedia.org/"), e["url"]
        os.makedirs(CACHE, exist_ok=True)
        subprocess.run(["curl", "-s", "--fail", "--max-time", "60", "-A", UA, "-o", path, e["url"]], check=True)
    got = sha1(path)
    if got != e["sha1"]:
        sys.exit("%s: sha1 %s, the manifest says %s" % (e["word"], got, e["sha1"]))
    return path


def sha1(path):
    return hashlib.sha1(open(path, "rb").read()).hexdigest()


def encode(src, dst, codec):
    args = {"ogg": ["-c:a", "libopus", "-b:a", "32k", "-ar", "48000"],
            "mp3": ["-c:a", "libmp3lame", "-b:a", "48k", "-ar", "44100"]}
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-ac", "1", "-af", FILTER, *args[codec],
                    "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", dst], check=True)


def site(manifest):
    """The site's copy: each usable clip by its word, with its reading, its files and its credit."""
    return {"yue": {e["word"]: {"jyutping": e["jyutping"], "ogg": "audio/yue/%s.ogg" % name(e["word"]),
                                "mp3": "audio/yue/%s.mp3" % name(e["word"]), "by": e["speaker"],
                                "license": e["license"],
                                "source": e["commons"], "use": usable(e)} for e in manifest["yue"]}}


def main():
    manifest = json.load(open(MANIFEST, encoding="utf-8"))
    os.makedirs(os.path.join(OUT, "yue"), exist_ok=True)
    for e in manifest["yue"]:
        src = fetch(e)
        for codec in ("ogg", "mp3"):
            encode(src, os.path.join(OUT, "yue", "%s.%s" % (name(e["word"]), codec)), codec)
        print("audio: %s %s" % (e["word"], e["jyutping"]))
    with open(SITE, "w", encoding="utf-8") as f:
        json.dump(site(manifest), f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")


if __name__ == "__main__":
    main()
