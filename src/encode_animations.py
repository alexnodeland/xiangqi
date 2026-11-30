"""Rendered loops -> docs/media/<name>.mp4 (site) and <name>.gif (README). python3 -I src/encode_animations.py"""

import os
import subprocess
import sys

ROOT = os.getcwd()
SRC = os.path.join(ROOT, "out", "anim")
DST = os.path.join(ROOT, "docs", "media")
os.makedirs(DST, exist_ok=True)
# GIF settings, best first: each loop takes the first that fits under GIF_MAX, the repo's large-file hook (6000 KB)
LADDER = [(640, 15, 160), (600, 12, 128), (560, 12, 112), (520, 10, 96), (480, 10, 80)]
GIF_MAX = 5_800_000

for name in sorted(os.listdir(SRC)):
    frames = os.path.join(SRC, name, "%04d.png")
    if not os.path.isdir(os.path.join(SRC, name)):
        continue
    mp4, gif = os.path.join(DST, name + ".mp4"), os.path.join(DST, name + ".gif")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "24", "-i", frames, "-c:v", "libx264",
                    "-pix_fmt", "yuv420p", "-crf", "24", "-preset", "slow", "-movflags", "+faststart", mp4], check=True)
    for w, fps, colours in LADDER:
        vf = ("fps=%d,scale=%d:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=%d:stats_mode=diff[p];"
              "[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle" % (fps, w, colours))
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "24", "-i", frames, "-vf", vf, "-loop",
                        "0", gif], check=True)
        if os.path.getsize(gif) <= GIF_MAX:
            break
    print("%-10s mp4 %6.0f KB   gif %6.0f KB (%d px, %d fps, %d colours)" % (
        name, os.path.getsize(mp4) / 1024, os.path.getsize(gif) / 1024, w, fps, colours))
    if os.path.getsize(gif) > GIF_MAX:
        sys.exit("%s.gif is still over %.1f MB at the smallest setting: shorten the loop" % (name, GIF_MAX / 1e6))
