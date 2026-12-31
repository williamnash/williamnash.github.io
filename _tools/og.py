"""Render images/og.jpg, the link-preview image. Run from the repo root: python3 _tools/og.py
Uses the light colours in public/css/site.css and the Home photo, so it always matches the site."""
import re
import subprocess
import tempfile
from pathlib import Path

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
css = Path("public/css/site.css").read_text()
tokens = re.search(r":root \{.*?\n\}", css, re.S).group()

page = f"""<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&display=swap">
<style>{tokens}
* {{ box-sizing: border-box; }}
body {{ margin: 0; width: 1200px; height: 630px; overflow: hidden; background: var(--bg); color: var(--fg); position: relative; }}
.text {{ position: absolute; left: 72px; top: 64px; bottom: 60px; width: 590px; display: flex; flex-direction: column; justify-content: space-between; }}
.who {{ display: flex; align-items: center; gap: 24px; }}
.who img {{ width: 112px; height: 112px; border-radius: 50%; }}
.name {{ font: 600 42px/1.1 var(--serif); letter-spacing: -0.015em; }}
.role {{ font: 400 23px/1.4 var(--sans); color: var(--muted); margin-top: 6px; }}
.head {{ font: 400 54px/1.12 var(--serif); letter-spacing: -0.02em; }}
.url {{ font: 500 23px var(--sans); color: var(--accent); }}
.photo {{ position: absolute; right: 0; top: 0; width: 430px; height: 630px; object-fit: cover; object-position: 62% 50%; }}
</style>
<div class="text">
  <div class="who"><img src="{Path('images/me-square.jpg').resolve().as_uri()}" alt=""><div><div class="name">William Nash</div><div class="role">Head of Engineering · Chloris Geospatial</div></div></div>
  <div class="head">My career has been spent where software meets the physical world.</div>
  <div class="url">williamnash.github.io</div>
</div>
<img class="photo" src="{Path('images/home.jpg').resolve().as_uri()}" alt="">"""

with tempfile.TemporaryDirectory() as tmp:
    source = Path(tmp) / "og.html"
    source.write_text(page)
    subprocess.run([CHROME, "--headless=new", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=1200,630",
                    "--virtual-time-budget=8000", f"--user-data-dir={tmp}/profile", f"--screenshot={tmp}/og.png",
                    source.as_uri()], check=True, capture_output=True, timeout=50)
    subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "85", f"{tmp}/og.png", "--out", "images/og.jpg"], check=True, capture_output=True)
