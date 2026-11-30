"""Images and data for the website (docs/): renders, piece tops, lineage tiles, the shared data file.
python3 -I src/site_assets.py   (after `just render` and `just art`)"""

import os
import shutil
import subprocess

ROOT = os.getcwd()
DOCS = os.path.join(ROOT, "docs")
IMG = os.path.join(DOCS, "img")
os.makedirs(os.path.join(IMG, "tops"), exist_ok=True)
os.makedirs(os.path.join(IMG, "lineage"), exist_ok=True)
os.makedirs(os.path.join(DOCS, "data"), exist_ok=True)


def magick(src, dst, *args):
    subprocess.run(["magick", src, *args, "-strip", dst], check=True)


# docs/data/set.json is written by src/i18n.py (it adds the Simplified twins of the translated fields)
for f in sorted(os.listdir(os.path.join(ROOT, "render"))):
    if f.endswith(".png"):
        magick(os.path.join(ROOT, "render", f), os.path.join(IMG, f[:-4] + ".jpg"), "-resize", "1600x1600>",
               "-quality", "84")
G = os.path.join(ROOT, "out", "glyphs")
for f in sorted(os.listdir(G)):
    if not f.endswith(".png") or f.startswith(("icon-", ".")):
        continue
    sub = "lineage" if f.startswith("lineage-") else "tops"
    magick(os.path.join(G, f), os.path.join(IMG, sub, f.replace("lineage-", "")), "-resize", "360x360")
shutil.copyfile(os.path.join(ROOT, "out", "board", "guide-preview.png"), os.path.join(IMG, "guide.png"))
shutil.copyfile(os.path.join(ROOT, "out", "board", "face-preview.png"), os.path.join(IMG, "face.png"))
total = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(DOCS) for f in fs)
print("docs/ is %.1f MB" % (total / 1e6))


# the guide's piece views (render/anatomy.py): laid on the lineage tiles' cream, the turn encoded as a short loop
A = os.path.join(ROOT, "render", "anatomy")
if os.path.isdir(A):
    TILE = "0xd8c3b2"
    os.makedirs(os.path.join(IMG, "anatomy"), exist_ok=True)
    os.makedirs(os.path.join(DOCS, "media"), exist_ok=True)
    stills = {"top": "top.png", "bottom": "bottom.png", "side": os.path.join("side", "0001.png"), "board": "board.png"}
    for name, src in stills.items():  # side.jpg is the loop's poster
        if os.path.exists(os.path.join(A, src)):
            magick(os.path.join(A, src), os.path.join(IMG, "anatomy", name + ".jpg"), "-background", "#d8c3b2",
                   "-flatten", "-resize", "360x360", "-quality", "86")
    frames = sorted(f for f in os.listdir(os.path.join(A, "side")) if f.endswith(".png"))
    if frames != ["%04d.png" % (i + 1) for i in range(len(frames))] or len(frames) < 48:  # a crash leaves a short turn
        raise SystemExit("render/anatomy/side has %d frames, not a whole turn: run render/anatomy.py again"
                         % len(frames))
    over = ["-f", "lavfi", "-i", "color=c=%s:s=480x480:r=24" % TILE, "-framerate", "24", "-i",
            os.path.join(A, "side", "%04d.png"), "-filter_complex", "[0][1]overlay=shortest=1,scale=360:360"]
    common = ["ffmpeg", "-y", "-loglevel", "error"]
    subprocess.run(common + over + ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "26", "-preset", "slow",
                                    "-movflags", "+faststart", "-an", os.path.join(DOCS, "media", "anatomy-side.mp4")],
                   check=True)
    subprocess.run(common + over + ["-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "36", "-row-mt", "1", "-an",
                                    os.path.join(DOCS, "media", "anatomy-side.webm")], check=True)
    for f in ("anatomy-side.mp4", "anatomy-side.webm"):
        print("%-18s %5.0f KB" % (f, os.path.getsize(os.path.join(DOCS, "media", f)) / 1024))
