"""Make the small web copies of photos in images/small/. Drops all camera and location metadata.
Run from the repo root: uv run --no-project --with pillow python _tools/photos.py [new photos to add]
New photos are saved in images/ at up to 2000 px, also without metadata."""
import sys
from pathlib import Path
from PIL import Image, ImageOps

IMAGES = Path("images")
# Gallery, Writing-card and top-of-Home photos, and the longest edge of each copy in pixels.
SMALL = {name: 900 for name in """angkor-wat.jpg grindelwald.jpeg shanghai.jpg vevey.jpeg bass-harbor.jpg burned-forest.jpg
    chocorua.jpg clouds-rest.jpg franconia-notch.jpg ruby-lake.jpg zion.jpg""".split()}
SMALL["mont-saleve.jpeg"] = 1100
SMALL["home.jpg"] = 1200


def load(name):
    return ImageOps.exif_transpose(Image.open(IMAGES / name)).convert("RGB")


def save(image, path):
    icc = image.info.get("icc_profile")
    clean = Image.new("RGB", image.size)
    clean.paste(image)
    clean.save(path, quality=80, optimize=True, progressive=True, icc_profile=icc)


for path in map(Path, sys.argv[1:]):
    if (IMAGES / path.name.lower()).exists():
        sys.exit(f"images/{path.name.lower()} already exists. Rename the new photo first.")
    photo = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    photo.thumbnail((2000, 2000), Image.LANCZOS)
    save(photo, IMAGES / path.name.lower())

(IMAGES / "small").mkdir(exist_ok=True)
for name, edge in SMALL.items():
    photo = load(name)
    photo.thumbnail((edge, edge), Image.LANCZOS)
    save(photo, IMAGES / "small" / name)
