#!/usr/bin/env python3
"""Download the real photos for the answer key from Wikimedia Commons.

The photos are CC0 (public domain dedication) or public domain. This script
downloads the original file, checks its SHA-1 against the one Commons lists,
resizes it to PHOTO_WIDTH pixels wide with an area average and writes it to
tools/answer-key/real/<id>/photo.jpg. The generator copies that file into the
answer key; the edits are made there.

Wikimedia sometimes answers a download of an original with "429 Too Many
Requests" and asks for a thumbnail instead. Then the script takes the
thumbnail at PHOTO_WIDTH (a size Wikimedia lists) and checks it against
THUMBNAIL_SHA1, the SHA-1 of that exact file, so the same bytes are checked
either way.

Run from the repo root:
    tools/answer-key/.venv/bin/python tools/answer-key/fetch-real-photos.py
    tools/answer-key/.venv/bin/python tools/answer-key/fetch-real-photos.py img-37-real-waterfall-clone
"""
import hashlib
import io
import json
import os
import sys
import time
import urllib.error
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
    # Stage 10 Part F: the three scratch pairs whose label was wrong at Low, and the clear sky.
    "img-36-real-group-retouch": "File:Black Watch group photo at statue.jpg",
    "img-37-real-waterfall-clone": "File:Waterfall in forest.jpg",
    "img-38-real-map-road": "File:USGS topographic map, Michigan, Wyandotte quadrangle (278613), 1906, 1-62500.jpg",
}

# The SHA-1 of the thumbnail at PHOTO_WIDTH, for the photos whose original Wikimedia
# will not hand over (HTTP 429). The same bytes are checked either way.
THUMBNAIL_SHA1 = {
    "img-36-real-group-retouch": "e396e938067f6dfeae5e53df876d8058fa41be12",
    "img-37-real-waterfall-clone": "8ff9c50ef3b4be5f5ecb725c5d59d55859872634",
    "img-38-real-map-road": "93ee2a8efdbe08a02020ce44c39c04963d76e632",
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
        except urllib.error.HTTPError as e:
            # Wikimedia's rate limit: the caller falls back to the thumbnail.
            if e.code == 429:
                raise
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))


def main():
    # Only the photos named on the command line, so one photo can be fetched again without
    # downloading every file (Wikimedia asks for a pause between the downloads).
    wanted = sys.argv[1:] or list(PHOTOS)
    photos = {pid: title for pid, title in PHOTOS.items() if pid in wanted}
    titles = "|".join(photos.values())
    d = api({"action": "query", "titles": titles, "prop": "imageinfo",
             "iiprop": "url|sha1|size|extmetadata", "iiurlwidth": str(PHOTO_WIDTH)})
    pages = {p["title"]: p for p in d["query"]["pages"].values()}
    for pid, title in photos.items():
        page = pages.get(title)
        if not page or "imageinfo" not in page:
            print(f"NOT FOUND {title}")
            continue
        ii = page["imageinfo"][0]
        em = ii.get("extmetadata", {})
        try:
            data = fetch(ii["url"])
            got = hashlib.sha1(data).hexdigest()
            ok = "OK " if got == ii["sha1"] else "SHA MISMATCH"
            source = "the original"
        except urllib.error.HTTPError:
            # The original is refused: take the thumbnail at PHOTO_WIDTH, which Wikimedia lists
            # as a size of its own, and check it against the SHA-1 recorded for it.
            thumb = ii.get("thumburl")
            if not thumb:
                print(f"NO THUMBNAIL {pid}: {title}")
                continue
            data = fetch(thumb)
            got = hashlib.sha1(data).hexdigest()
            ok = "OK " if got == THUMBNAIL_SHA1.get(pid) else "SHA MISMATCH"
            source = "the thumbnail"
        print(f"{ok} {pid}: {title} ({source})")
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
        time.sleep(3)


if __name__ == "__main__":
    main()
