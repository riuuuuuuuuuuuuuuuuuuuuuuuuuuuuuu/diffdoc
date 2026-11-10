# Builds the scratch PDFs the OCR spike measures (Stage 7 Part B): a scanned page with 300 words,
# and two files of 50 scanned pages each (the worst case the 50-page limit allows). They are never in
# the repository: they are written into tools/browser-checks/pairs/, which git ignores.
#
#   tools/answer-key/.venv/bin/python tools/browser-checks/make-ocr-pdfs.py
#
# The scans are made with the answer key's own code (tools/answer-key/generate.py), so they look like
# the answer key's scanned pages: 200 dpi, skewed, blurred, speckled, no text layer.

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "answer-key"))
import generate as G  # noqa: E402

OUT = os.path.join(HERE, "pairs", "ocr-spike")
SIZE = 11
LEAD = 18
WIDTH = 451


def ops_for_lines(lines):
    """The text ops of one page, from its lines."""
    return [("text", 72, 770 - LEAD * k, "F1", SIZE, line) for k, line in enumerate(lines)]


def scanned_page(lines, seed, name, angle=0.35):
    """One page drawn as a scan: the text is turned into a picture, with no text layer."""
    _, images = G.scan_page(ops_for_lines(lines), seed, angle=angle)
    return [("image", name, 0, 0, G.A4[0], G.A4[1])], {name: images["Scan"]}


def paragraph_lines(text):
    return G.wrap(text, SIZE, WIDTH)


def words_of(text):
    return text.split()


def build_words_pair():
    """A scanned page with 300 words, and the same page with one word changed."""
    text = " ".join(G.REPORT)
    words = words_of(text)[:300]
    words[150] = "bridge" if words[150] != "bridge" else "harbour"
    page_text = " ".join(words)
    lines = paragraph_lines(page_text)
    # The lines are written as one paragraph; the scan keeps them where they are.
    page, images = scanned_page(lines, 11, "Scan")
    new_words = list(words)
    new_words[150] = "tunnel" if new_words[150] != "tunnel" else "viaduct"
    new_lines = paragraph_lines(" ".join(new_words))
    new_page, new_images = scanned_page(new_lines, 12, "Scan", angle=-0.25)
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "words300-old.pdf"), "wb") as f:
        f.write(G.build_pdf([page], images=images, title="Scanned document"))
    with open(os.path.join(OUT, "words300-new.pdf"), "wb") as f:
        f.write(G.build_pdf([new_page], images=new_images, title="Scanned document"))
    return len(words), len(lines)


def build_fifty_pair():
    """Two files of 50 scanned pages each: the worst case the page limit allows."""
    pages = []
    images = {}
    new_pages = []
    new_images = {}
    for n in range(50):
        text = " ".join(G.REPORT[n % len(G.REPORT):] + G.REPORT[: n % len(G.REPORT)])
        lines = paragraph_lines(text)
        page, imgs = scanned_page(lines, 100 + n, f"Scan{n + 1}")
        pages.append(page)
        images.update(imgs)
        # The new file differs on one page: one word changed.
        if n == 24:
            lines = list(lines)
            lines[0] = lines[0].replace("harbour", "harbour-", 1)
        new_page, new_imgs = scanned_page(lines, 200 + n, f"Scan{n + 1}", angle=-0.2)
        new_pages.append(new_page)
        new_images.update(new_imgs)
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "fifty-old.pdf"), "wb") as f:
        f.write(G.build_pdf(pages, images=images, title="Scanned document"))
    with open(os.path.join(OUT, "fifty-new.pdf"), "wb") as f:
        f.write(G.build_pdf(new_pages, images=new_images, title="Scanned document"))
    return len(pages), len(new_pages)


if __name__ == "__main__":
    words, lines = build_words_pair()
    print(f"words300-old.pdf and words300-new.pdf: {words} words, {lines} lines")
    old, new = build_fifty_pair()
    print(f"fifty-old.pdf: {old} pages; fifty-new.pdf: {new} pages")
    for name in sorted(os.listdir(OUT)):
        print(f"  {name}: {os.path.getsize(os.path.join(OUT, name)):,} bytes")
