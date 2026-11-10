#!/usr/bin/env python3
"""Download the six real photos for the answer key from Wikimedia Commons.

The photos are CC0 (public domain dedication) or public domain. This script
downloads the original file, checks its SHA-1 against the one Commons lists,
resizes it to PHOTO_WIDTH pixels wide with an area average and writes it to
tools/answer-key/real/<id>/photo.jpg. The generator copies that file into the
answer key; the edits are made there.

Run from the repo root:
    tools/answer-key/.venv/bin/python tools/answer-key/fetch-real-photos.py
"""
import hashlib
import io
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
REAL = Path(__file__).resolve().parent / "real"
API = "https://commons.wikimedia.org/w/api.php"
UA = "DiffDoc-answer-key/1.0 (real photos for a local test answer key)"
PHOTO_WIDTH = 1920
PHOTO_QUALITY = 95

# id -> Commons file title. The licence, author and SHA-1 are read from Commons
# and written to answer-key/CREDITS.md by hand (checked against this script).
PHOTOS = {
    "img-29-real-street": "File:People crossing street (Unsplash).jpg",
    "img-30-real-room": "File:The living room that needs houseplants.jpg",
    "img-31-real-table": "File:Kitchen table (Unsplash).jpg",
    "img-32-real-landscape": "File:Boathouse on a mountain lake (Unsplash).jpg",
    "img-33-real-sign": "File:Sang Lung Bakery shop sign.jpg",
    "img-34-real-market": "File:Fish stall in Bolton Market.jpg",
}


def api(params, tries=6):
    params = dict(params, format="json")
    url = API + "?" + urllib.parse.urlencode(params)
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        except Exception as e:
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))


def fetch(url, tries=5):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=300) as r:
                return r.read()
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))


def main():
    titles = "|".join(PHOTOS.values())
    d = api({"action": "query", "titles": titles, "prop": "imageinfo",
             "iiprop": "url|sha1|size|extmetadata"})
    pages = {p["title"]: p for p in d["query"]["pages"].values()}
    for pid, title in PHOTOS.items():
        page = pages.get(title)
        if not page or "imageinfo" not in page:
            print(f"NOT FOUND {title}")
            continue
        ii = page["imageinfo"][0]
        em = ii.get("extmetadata", {})
        data = fetch(ii["url"])
        got = hashlib.sha1(data).hexdigest()
        ok = "OK " if got == ii["sha1"] else "SHA MISMATCH"
        print(f"{ok} {pid}: {title}")
        print(f"    licence {em.get('LicenseShortName', {}).get('value', '')} "
              f"sha1 {got} ({len(data)} bytes, {ii['width']}x{ii['height']})")
        img = Image.open(io.BytesIO(data))
        img.load()
        if img.mode != "RGB":
            img = img.convert("RGB")
        if img.width > PHOTO_WIDTH:
            h = round(img.height * PHOTO_WIDTH / img.width)
            img = img.resize((PHOTO_WIDTH, h), Image.BOX)
        out = REAL / pid
        out.mkdir(parents=True, exist_ok=True)
        img.save(out / "photo.jpg", "JPEG", quality=PHOTO_QUALITY, optimize=True)
        size = (out / "photo.jpg").stat().st_size
        print(f"    wrote {out / 'photo.jpg'} {img.size[0]}x{img.size[1]} {size} bytes")


if __name__ == "__main__":
    main()
