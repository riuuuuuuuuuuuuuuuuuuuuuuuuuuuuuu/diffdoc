"""Generate the DiffDoc answer key (SPEC.md section 10).

Writes answer-key/pairs/<id>/{old.*, new.*, expected.json} for every pair
and answer-key/index.json. Files made by other programs are copied from
tools/answer-key/real/. Output is deterministic: running it twice gives
the same bytes.

Run from the repo root:
    python3 -m venv tools/answer-key/.venv
    tools/answer-key/.venv/bin/pip install -r tools/answer-key/requirements.txt
    tools/answer-key/.venv/bin/python tools/answer-key/generate.py

Needs the FreeSans and DejaVu fonts (fonts-freefont-ttf, fonts-dejavu-core).
"""

import base64
import io
import json
import random
import shutil
import struct
import zipfile
import zlib
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
KEY = ROOT / "answer-key"
PAIRS_DIR = KEY / "pairs"

FONT_SANS = "/usr/share/fonts/truetype/freefont/FreeSans.ttf"
FONT_SANS_BOLD = "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf"
FONT_DEJAVU_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

SCAN_NOTICE = ("This file is a scan. DiffDoc read the text from the pages, "
               "so a few changes may be reading errors.")
MSG_DAMAGED = "This file is damaged and couldn't be opened."
MSG_UNSAFE = "This file couldn't be opened safely, so DiffDoc stopped."
# Stage 4 decision 47: the Word version of the section 8 password message.
MSG_WORD_PASSWORD = ("This Word file is password-protected, so DiffDoc can't open it. "
                     "Remove the password and try again.")
# Stage 12 Part H, the owner's answer of 2026-11-30, 12.19: the pairing refusal names every
# pair the engine really compares, and no other (a PDF with a Word file is refused).
MSG_CANT_PAIR = ("These two files can't be compared with each other. Choose two PDF files, "
                 "two Word files, two text or code files, two images, or two SVG files.")

# Stage 11 Part B (SPEC decision 198): the message of a picture over the ceiling, and the
# ceiling itself. The size is the picture's own, read from its header, and it is rounded the
# way the site's size messages round: whole megapixels, and one decimal (rounded up) when the
# whole number would not show that the picture is over the ceiling.
IMAGE_CEILING_MEGAPIXELS = 120


def msg_picture_too_large(width, height):
    """The message of a picture over the ceiling (Stage 11 Part B, decision 198)."""
    megapixels = width * height / 1_000_000
    whole = int(megapixels + 0.5)
    if whole > IMAGE_CEILING_MEGAPIXELS:
        size = str(whole)
    else:
        size = f"{int(megapixels * 10 + 0.999999) / 10:.1f}"
    return (f"This picture is {size} megapixels. DiffDoc opens pictures up to "
            f"{IMAGE_CEILING_MEGAPIXELS} megapixels.")

# Label -> change type, from SPEC.md section 3. Used to catch typos here.
CATALOGUE = {
    "Paragraph added": "Added", "Paragraph removed": "Removed",
    "Text changed": "Modified", "Paragraph moved": "Modified",
    # The code family (Stage 12 Part D): the labels of the owner's answer of 2026-11-24,
    # question 12.3, and of 2026-11-26, question 12.11.
    "Line added": "Added", "Line removed": "Removed",
    "Line changed": "Modified", "Line moved": "Modified",
    "Heading added": "Added", "Heading removed": "Removed",
    "Heading changed": "Modified", "Heading moved": "Modified",
    "List item added": "Added", "List item removed": "Removed",
    "List item changed": "Modified", "List item moved": "Modified",
    "Formatting changed": "Modified", "Style changed": "Modified",
    "Table added": "Added", "Table removed": "Removed",
    "Table row added": "Added", "Table row removed": "Removed",
    "Table row changed": "Modified", "Table row moved": "Modified",
    "Image added": "Added", "Image removed": "Removed",
    "Image changed": "Modified", "Image moved": "Modified",
    "Image resized": "Modified",
    "Page added": "Added", "Page removed": "Removed",
    "Page moved": "Modified", "Page layout changed": "Modified",
    "Header added": "Added", "Header removed": "Removed",
    "Header changed": "Modified", "Footer added": "Added",
    "Footer removed": "Removed", "Footer changed": "Modified",
    "Document property changed": "Modified",
    "Area added": "Added", "Area removed": "Removed", "Area changed": "Modified",
    "Image shifted": "Modified", "Image scaled": "Modified",
    "Image rotated": "Modified", "Dimensions changed": "Modified",
    "Resolution changed": "Modified", "Format changed": "Modified",
    "Metadata changed": "Modified",
    "Element added": "Added", "Element removed": "Removed",
    "Element changed": "Modified", "Element moved": "Modified",
}
CONTENT_TYPES = {"Text", "Formatting", "Image", "Table", "Page", "Metadata", "SVG element"}

INDEX = []
OVERSIZED_BUILDER = "scripts/build-oversized-pdf.mjs"


# --------------------------------------------------------------------------
# Expected-file helpers
# --------------------------------------------------------------------------

def change(label, content_type, location, **fields):
    assert label in CATALOGUE, label
    assert content_type in CONTENT_TYPES, content_type
    out = {"type": CATALOGUE[label], "label": label,
           "contentType": content_type, "location": location}
    out.update(fields)
    return out


def area_position(box, width, height):
    """Name the ninth of the picture that holds the box centre (SPEC 3.8)."""
    x, y, w, h = box
    cx, cy = x + w / 2, y + h / 2
    col = ["left", "centre", "right"][min(2, int(3 * cx / width))]
    row = ["top", "middle", "bottom"][min(2, int(3 * cy / height))]
    if row == "middle" and col == "centre":
        return "centre"
    if row == "middle":
        return f"middle {col}"
    if col == "centre":
        return f"{row} centre"
    return f"{row} {col}"


def area(label, n, box, size, **fields):
    loc = f"Area {n} · {area_position(box, *size)}"
    x, y, w, h = box
    return change(label, "Image", loc,
                  box={"x": round(x), "y": round(y), "w": round(w), "h": round(h)},
                  **fields)


def emit(pid, category, spec_row, tests, kind, old, new, expect,
         options=None, notes=None, decisions=None, built_by=OVERSIZED_BUILDER, oq6=True):
    """Write one pair. old/new are (filename, bytes). bytes None means the file
    is too big to keep in the repo and is built on demand (see built_by)."""
    d = PAIRS_DIR / pid
    d.mkdir(parents=True, exist_ok=True)
    for name, data in (old, new):
        if data is not None:
            (d / name).write_bytes(data)
    exp = {
        "id": pid,
        "category": category,
        "specRow": spec_row,
        "tests": tests,
        "kind": kind,
        "files": {
            "old": {"name": old[0], "bytes": len(old[1])} if old[1] is not None
                   else {"name": old[0], "bytes": None, "builtBy": built_by},
            "new": {"name": new[0], "bytes": len(new[1])} if new[1] is not None
                   else {"name": new[0], "bytes": None, "builtBy": built_by},
        },
        "options": options or {},
    }
    exp.update(expect)
    exp.setdefault("outcome", "compare")
    exp.setdefault("changes", [])
    exp.setdefault("unscored", [])
    if exp["outcome"] == "compare":
        # SPEC section 4: the summary counts individual changes; groups do not
        # change it. Default filters and switches, plus any in options.
        types = [c["type"] for c in exp["changes"]]
        exp["summary"] = {"total": len(types), "added": types.count("Added"),
                          "removed": types.count("Removed"), "modified": types.count("Modified")}
    exp["notes"] = notes or []
    exp["decisions"] = (["OQ-6"] if (category == "Text and Markdown" and oq6) else []) + (decisions or [])
    if kind == "leave-alone":
        assert exp["changes"] == [], pid
    (d / "expected.json").write_text(json.dumps(exp, indent=2, ensure_ascii=False) + "\n")
    INDEX.append({
        "id": pid, "category": category, "specRow": spec_row, "kind": kind,
        "old": f"pairs/{pid}/{old[0]}", "new": f"pairs/{pid}/{new[0]}",
        "expected": f"pairs/{pid}/expected.json",
        "changeCount": len(exp["changes"]),
    })


def text_bytes(paragraphs):
    return ("\n\n".join(paragraphs) + "\n").encode("utf-8")


def line_of(paragraphs, i):
    """1-based line of paragraph i when joined with blank lines."""
    return 2 * i + 1


# --------------------------------------------------------------------------
# Text and Markdown
# --------------------------------------------------------------------------

def gen_text():
    cat = "Text and Markdown"

    old = ["Hello world",
           "This file is part of the DiffDoc answer key. Only the first line changes.",
           "The rest of the text stays exactly the same."]
    new = ["Hello everyone"] + old[1:]
    emit("text-01-words-edited", cat, "Words edited", "Word-level detection", "find-it",
         ("old.txt", text_bytes(old)), ("new.txt", text_bytes(new)),
         {"changes": [change("Text changed", "Text", "Line 1",
                             oldValue="Hello world", newValue="Hello everyone",
                             wordsRemoved=["world"], wordsAdded=["everyone"])]})

    old = ["Meeting notes for the spring planning session.",
           "The venue is booked for the second week of April.",
           "Catering will be provided by the usual supplier.",
           "Parking is available behind the main building.",
           "Please confirm attendance by Friday."]
    added = "A projector and a whiteboard will be set up in the room."
    new = [old[0], old[1], old[3], added, old[4]]
    emit("text-02-paragraph-added-removed", cat, "Paragraph added and removed",
         "Simple add and remove", "find-it",
         ("old.txt", text_bytes(old)), ("new.txt", text_bytes(new)),
         {"changes": [
             change("Paragraph removed", "Text", f"Line {line_of(old, 2)}", oldValue=old[2]),
             change("Paragraph added", "Text", f"Line {line_of(new, 3)}", newValue=added)]})

    old = ["Step one: unpack the box and check every part against the list.",
           "Step two: attach the legs to the frame with the long screws.",
           "Step three: fit the shelves and tighten every screw by hand.",
           "Safety note: keep small parts away from children at all times."]
    new = [old[3], old[0], old[1], old[2]]
    emit("text-03-paragraph-moved", cat, "Paragraph moved", "Move detection", "find-it",
         ("old.txt", text_bytes(old)), ("new.txt", text_bytes(new)),
         {"changes": [change("Paragraph moved", "Text", "Line 1",
                             oldLocation=f"Line {line_of(old, 3)}", newLocation="Line 1",
                             oldValue=old[3], newValue=old[3])]})

    # The same paragraph moves and is edited (SPEC section 4: a group shows as one line).
    edited = "Safety note: keep small parts away from children and pets at all times."
    new = [edited, old[0], old[1], old[2]]
    emit("text-06-paragraph-moved-and-edited", cat, "Paragraph moved and edited",
         "Move detection", "find-it",
         ("old.txt", text_bytes(old)), ("new.txt", text_bytes(new)),
         {"changes": [
             change("Paragraph moved", "Text", "Line 1",
                    oldLocation=f"Line {line_of(old, 3)}", newLocation="Line 1",
                    oldValue=old[3], newValue=edited),
             change("Text changed", "Text", "Line 1",
                    oldValue=old[3], newValue=edited,
                    wordsRemoved=[], wordsAdded=["and", "pets"])]},
         notes=["The safety note moves to the top and is edited in the same edit. The two cards "
                "share a group, so the change list shows one line with a count (SPEC section 4). "
                "The summary still counts both cards."])

    old = ["The quarterly review is on Monday at ten.",
           "Bring the latest numbers and one question for the team.",
           "Coffee will be ready before the meeting starts."]
    new_txt = ("The  quarterly review is on Monday at ten.   \n\n\n"
               "Bring the latest numbers and one question\tfor the team.\n\n"
               "  Coffee will be ready before the  meeting starts.\n")
    emit("text-04-spacing-only", cat, "Spacing only", "Leave it alone", "leave-alone",
         ("old.txt", text_bytes(old)), ("new.txt", new_txt.encode()),
         {}, options={"ignoreSpacing": True},
         notes=["Only spaces, tabs and blank lines differ.",
                "Scored with the ignore-spacing switch on, as SPEC section 10 says."])

    old = ["the quarterly review is on monday at ten.",
           "bring the latest numbers and one question for the team.",
           "coffee will be ready before the meeting starts."]
    new = ["The Quarterly Review is on Monday at ten.",
           "Bring the latest numbers and one question for the team.",
           "COFFEE will be ready before the meeting starts."]
    emit("text-05-capitals-only", cat, "Capitals only", "Leave it alone", "leave-alone",
         ("old.txt", text_bytes(old)), ("new.txt", text_bytes(new)),
         {}, options={"ignoreCapitals": True},
         notes=["Only letter case differs.",
                "Scored with the ignore-capitals switch on, as SPEC section 10 says."])

    items_old = ["Apples", "Bread", "Cheese", "Dates", "Eggs", "Flour"]
    items_new = ["Dates", "Apples", "Cheese", "Eggs", "Flour", "Bread"]

    def shopping(items):
        return ("# Shopping list\n\nThings to buy for the weekend:\n\n"
                + "".join(f"- {i}\n" for i in items) + "\nThanks!\n").encode()
    first = 5  # line of the first list item
    emit("md-01-list-reordered", cat, "List reordered", "Moves inside a list", "find-it",
         ("old.md", shopping(items_old)), ("new.md", shopping(items_new)),
         {"changes": [
             change("List item moved", "Text", f"Line {first + items_new.index(i)}",
                    oldLocation=f"Line {first + items_old.index(i)}",
                    newLocation=f"Line {first + items_new.index(i)}",
                    oldValue=i, newValue=i)
             for i in ("Dates", "Bread")]},
         notes=["Dates moved to the top and Bread moved to the bottom. "
                "Apples, Cheese, Eggs and Flour keep their relative order, "
                "so exactly two items moved."])

    old = ("# Project brief\n\n## Goals\n\nShip the first version before the summer.\n\n"
           "## Delivery\n\nThe team delivers in three stages.\n")
    new = old.replace("## Delivery", "Delivery")
    emit("md-02-heading-became-paragraph", cat, "Heading became a paragraph",
         "Style change", "find-it",
         ("old.md", old.encode()), ("new.md", new.encode()),
         {"changes": [change("Style changed", "Formatting", "Line 7",
                             oldValue="Delivery", newValue="Delivery",
                             oldStyle="Heading 2", newStyle="Paragraph")]})

    old = ("# Release plan\n\nThe release goes out on the first of June.\n\n"
           "Please note that the deadline is firm.\n\nQuestions go to the release channel.\n")
    new = old.replace("the deadline is", "the **deadline** is")
    emit("md-03-bold-added", cat, "Bold added", "Formatting", "find-it",
         ("old.md", old.encode()), ("new.md", new.encode()),
         {"changes": [change("Formatting changed", "Formatting", "Line 5",
                             property="bold", text="deadline",
                             oldValue="Please note that the deadline is firm.",
                             newValue="Please note that the deadline is firm.")]})


# --------------------------------------------------------------------------
# DOCX writer
# --------------------------------------------------------------------------

W_NS = ('xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
        'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"')
ZIP_TIME = (2026, 1, 1, 0, 0, 0)


def xml_escape(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def w_run(text, props=None):
    props = props or {}
    rpr = ""
    # Schema order: rFonts, b, i, color, sz. The pairs before Stage 8 use only bold and colour,
    # so their bytes do not change.
    if props.get("font"):
        rpr += f'<w:rFonts w:ascii="{props["font"]}" w:hAnsi="{props["font"]}"/>'
    if props.get("bold"):
        rpr += "<w:b/>"
    if props.get("italic"):
        rpr += "<w:i/>"
    if props.get("color"):
        rpr += f'<w:color w:val="{props["color"]}"/>'
    if props.get("size"):
        rpr += f'<w:sz w:val="{props["size"]}"/>'
    rpr = f"<w:rPr>{rpr}</w:rPr>" if rpr else ""
    return f'<w:r>{rpr}<w:t xml:space="preserve">{xml_escape(text)}</w:t></w:r>'


def w_field(instr, cached):
    return ('<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
            f'<w:r><w:instrText xml:space="preserve"> {instr} </w:instrText></w:r>'
            '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
            f'<w:r><w:t>{cached}</w:t></w:r>'
            '<w:r><w:fldChar w:fldCharType="end"/></w:r>')


def w_para(content, style=None, align=None):
    """content: plain text (a str, escaped into one run), or a list of ready-made
    run XML fragments from w_run / w_field (joined as they are, never escaped)."""
    ppr = ""
    if style:
        ppr += f'<w:pStyle w:val="{style}"/>'
    if align:
        ppr += f'<w:jc w:val="{align}"/>'
    ppr = f"<w:pPr>{ppr}</w:pPr>" if ppr else ""
    if isinstance(content, str):
        # Plain text only. Run XML passed as a string would be escaped into
        # visible text (the bug fixed on 2026-10-11), so refuse it loudly.
        if "<w:" in content:
            raise ValueError("w_para: pass run XML as a list of runs, not as a string")
        content = w_run(content)
    else:
        content = "".join(content)
    return f"<w:p>{ppr}{content}</w:p>"


def w_table(rows, col_width=3000):
    cols = len(rows[0])
    grid = "".join(f'<w:gridCol w:w="{col_width}"/>' for _ in range(cols))
    out = ('<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/>'
           f'</w:tblPr><w:tblGrid>{grid}</w:tblGrid>')
    for r, row in enumerate(rows):
        out += "<w:tr>"
        for cell in row:
            run = w_run(cell, {"bold": r == 0})
            out += (f'<w:tc><w:tcPr><w:tcW w:w="{col_width}" w:type="dxa"/></w:tcPr>'
                    f"<w:p>{run}</w:p></w:tc>")
        out += "</w:tr>"
    return out + "</w:tbl>"


def w_image(rid, name, cx, cy, pic_id):
    return ('<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">'
            f'<wp:extent cx="{cx}" cy="{cy}"/><wp:docPr id="{pic_id}" name="Picture {pic_id}"/>'
            '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'
            '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
            f'<pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="{name}"/><pic:cNvPicPr/></pic:nvPicPr>'
            f'<pic:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
            f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>'
            '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>'
            '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>')


PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'

STYLES_XML = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles {W_NS}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>
<w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/>
<w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/>
<w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/>
</w:tblBorders></w:tblPr></w:style>
</w:styles>"""


def zip_write(z, name, data):
    info = zipfile.ZipInfo(name, ZIP_TIME)
    info.compress_type = zipfile.ZIP_DEFLATED
    z.writestr(info, data)


def build_docx(body, title, header=None, footer=None, images=None, huge_document_bytes=0,
               author="DiffDoc answer key", core_extra="", app_pages=None, page_setup=None,
               document_xml=None, extra_parts=None):
    """body: list of XML fragments. header/footer: inner paragraph XML.
    images: {rid: (filename, png_bytes)}. huge_document_bytes pads document.xml.
    author: dc:creator. core_extra: more core.xml elements (cp:lastModifiedBy,
    cp:revision...). app_pages: the page count app.xml claims, or none.
    page_setup: raw XML for w:pgSz and w:pgMar inside the final w:sectPr; defaults
    to A4 portrait (Stage 6 Part H overrides it for the layout pairs)."""
    images = images or {}
    ct = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
          '<Default Extension="xml" ContentType="application/xml"/>'
          '<Default Extension="png" ContentType="image/png"/>'
          '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
          '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
          '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
          '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>')
    if header:
        ct += '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>'
    if footer:
        ct += '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
    ct += "</Types>"

    rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
            '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
            '</Relationships>')

    doc_rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>')
    sect = ""
    if header:
        doc_rels += '<Relationship Id="rIdHeader1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>'
        sect += '<w:headerReference w:type="default" r:id="rIdHeader1"/>'
    if footer:
        doc_rels += '<Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
        sect += '<w:footerReference w:type="default" r:id="rIdFooter1"/>'
    for rid, (fname, _) in images.items():
        doc_rels += f'<Relationship Id="{rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/{fname}"/>'
    doc_rels += "</Relationships>"
    if page_setup is None:
        page_setup = ('<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" '
                      'w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>')
    sect += page_setup

    head = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document {W_NS}>'
    tail = "<w:body>" + "".join(body) + f"<w:sectPr>{sect}</w:sectPr></w:body></w:document>"

    core = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
            'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
            'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            f"<dc:title>{xml_escape(title)}</dc:title><dc:creator>{xml_escape(author)}</dc:creator>"
            + (core_extra or (
                '<dcterms:created xsi:type="dcterms:W3CDTF">2026-01-01T00:00:00Z</dcterms:created>'
                '<dcterms:modified xsi:type="dcterms:W3CDTF">2026-01-01T00:00:00Z</dcterms:modified>'))
            + "</cp:coreProperties>")
    app = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
           '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
           "<Application>DiffDoc answer key generator</Application>"
           + (f"<Pages>{app_pages}</Pages>" if app_pages is not None else "") + "</Properties>")

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        zip_write(z, "[Content_Types].xml", ct)
        zip_write(z, "_rels/.rels", rels)
        if huge_document_bytes:
            # Valid XML: an enormous comment before the body.
            info = zipfile.ZipInfo("word/document.xml", ZIP_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            with z.open(info, "w", force_zip64=True) as f:
                f.write((head + "<!--").encode())
                chunk = b" " * (1 << 20)
                for _ in range(huge_document_bytes >> 20):
                    f.write(chunk)
                f.write(("-->" + tail).encode())
        else:
            zip_write(z, "word/document.xml", document_xml if document_xml is not None else head + tail)
        zip_write(z, "word/_rels/document.xml.rels", doc_rels)
        zip_write(z, "word/styles.xml", STYLES_XML)
        if header:
            zip_write(z, "word/header1.xml",
                      f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr {W_NS}>{header}</w:hdr>')
        if footer:
            zip_write(z, "word/footer1.xml",
                      f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr {W_NS}>{footer}</w:ftr>')
        for fname, data in images.values():
            zip_write(z, f"word/media/{fname}", data)
        zip_write(z, "docProps/core.xml", core)
        zip_write(z, "docProps/app.xml", app)
        for name, data in (extra_parts or {}).items():
            zip_write(z, name, data)
    return buf.getvalue()


# --------------------------------------------------------------------------
# Pictures used inside documents
# --------------------------------------------------------------------------

def bar_chart(colour, values, size=(400, 250)):
    img = Image.new("RGB", size, "white")
    d = ImageDraw.Draw(img)
    d.line([(30, 220), (380, 220)], fill="black", width=2)
    d.line([(30, 20), (30, 220)], fill="black", width=2)
    for i, v in enumerate(values):
        x = 50 + i * 55
        d.rectangle([x, 220 - v, x + 35, 219], fill=colour)
    return img


def png_bytes(img):
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def jpeg_bytes(img, quality=90):
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=quality)
    return buf.getvalue()


CHART_A = bar_chart("#1e6fd9", [60, 120, 90, 160, 140, 180])
CHART_B = bar_chart("#e07b00", [170, 80, 150, 60, 110, 40])


# --------------------------------------------------------------------------
# Word
# --------------------------------------------------------------------------

def gen_word():
    cat = "Word"
    h = lambda t: w_para(t, style="Heading1")

    intro = "This plan describes how the new visitor centre will be built and opened."
    estimates = "All figures in this plan are estimates and may change."
    timeline_old = "The first release is planned for March, followed by a review in April."
    timeline_new = timeline_old.replace("March", "May")
    risks = "The main risk is a late delivery of the glass panels for the entrance."

    def plan(timeline, estimates_runs):
        return [h("1. Introduction"), w_para(intro), w_para(estimates_runs),
                h("2. Timeline"), w_para(timeline), h("3. Risks"), w_para(risks)]
    plain_est = [w_run(estimates)]
    old = build_docx(plan(timeline_old, plain_est), "Visitor centre plan")
    new = build_docx(plan(timeline_new, plain_est), "Visitor centre plan")
    emit("docx-01-text-edited", cat, "Text edited", "Baseline", "find-it",
         ("old.docx", old), ("new.docx", new),
         {"changes": [change("Text changed", "Text", 'Under "2. Timeline"',
                             oldValue=timeline_old, newValue=timeline_new,
                             wordsRemoved=["March"], wordsAdded=["May"])]},
         notes=["No page breaks, so the page is not known and the heading form is used "
                "(SPEC section 5)."])

    red_est = [w_run("All figures in this plan are "), w_run("estimates", {"color": "FF0000"}),
               w_run(" and may change.")]
    old = build_docx(plan(timeline_old, plain_est), "Visitor centre plan")
    new = build_docx(plan(timeline_old, red_est), "Visitor centre plan")
    emit("docx-02-formatting-only", cat, "Formatting only", "Formatting", "find-it",
         ("old.docx", old), ("new.docx", new),
         {"changes": [change("Formatting changed", "Formatting", 'Under "1. Introduction"',
                             property="colour", text="estimates",
                             oldValue="automatic", newValue="#FF0000")]},
         notes=["The word 'estimates' turns red. Nothing else changes."])

    header = ["Quarter", "Units sold", "Revenue (EUR)"]
    rows = [header, ["Q1", "1,000", "12,000"], ["Q2", "1,100", "13,200"], ["Q3", "1,250", "15,000"]]

    def sales(rows):
        return [h("Sales figures"), w_para("The table below lists sales per quarter."),
                w_table(rows), w_para("Figures are rounded to the nearest unit.")]
    rows_edit = [r[:] for r in rows]
    rows_edit[2][2] = "13,750"
    emit("docx-03-table-row-edited", cat, "Table row edited", "Tables", "find-it",
         ("old.docx", build_docx(sales(rows), "Sales figures")),
         ("new.docx", build_docx(sales(rows_edit), "Sales figures")),
         {"changes": [change("Table row changed", "Table", "Table 1, row 3",
                             oldValue="Q2 | 1,100 | 13,200", newValue="Q2 | 1,100 | 13,750",
                             cells=[{"column": 3, "header": "Revenue (EUR)",
                                     "oldValue": "13,200", "newValue": "13,750"}])]},
         notes=["Rows are counted from the top of the table, header row included."])

    rows_add = rows + [["Q4", "1,400", "16,800"]]
    emit("docx-04-table-row-added", cat, "Table row added", "Tables", "find-it",
         ("old.docx", build_docx(sales(rows), "Sales figures")),
         ("new.docx", build_docx(sales(rows_add), "Sales figures")),
         {"changes": [change("Table row added", "Table", "Table 1, row 5",
                             newValue="Q4 | 1,400 | 16,800")]},
         notes=["Rows are counted from the top of the table, header row included."])

    def chart_doc(img):
        return build_docx(
            [h("Monthly chart"), w_para("The chart shows visitors per month."),
             w_image("rIdImg1", "chart.png", 3810000, 2381250, 1),
             w_para("Figure 1: Visitors per month.")],
            "Monthly chart", images={"rIdImg1": ("chart.png", png_bytes(img))})
    emit("docx-05-image-swapped", cat, "Image swapped", "Images", "find-it",
         ("old.docx", chart_doc(CHART_A)), ("new.docx", chart_doc(CHART_B)),
         {"changes": [change("Image changed", "Image", 'Under "Monthly chart"')]},
         notes=["Same position and same display size, different picture."])

    minutes = [h("Meeting minutes"),
               w_para("The board met on the third of February to agree the budget."),
               w_para("All members were present and the budget was approved.")]

    def hdr(text):
        return w_para(text, style="Header")
    emit("docx-06-header-edited", cat, "Header edited", "Headers", "find-it",
         ("old.docx", build_docx(minutes, "Meeting minutes", header=hdr("Acme Corp | Draft"))),
         ("new.docx", build_docx(minutes, "Meeting minutes", header=hdr("Acme Corp | Final"))),
         {"changes": [change("Header changed", "Text", "Header",
                             oldValue="Acme Corp | Draft", newValue="Acme Corp | Final")]},
         notes=["The body text is identical. The change must not be reported as body text.",
                "No page breaks, so the page is not known and the location is plain "
                "\"Header\" (SPEC section 5)."])

    pages = []
    for i, topic in enumerate(["Overview", "Findings", "Next steps"]):
        if i:
            pages.append(PAGE_BREAK)
        pages += [h(topic), w_para(f"This page covers the {topic.lower()} of the annual audit.")]

    def footer(page_cached, total_cached):
        return w_para([w_run("Page "), w_field("PAGE", page_cached), w_run(" of "),
                       w_field("NUMPAGES", total_cached)], style="Footer", align="center")
    emit("docx-07-footer-page-numbers", cat, "Footer page numbers", "Leave it alone",
         "leave-alone",
         ("old.docx", build_docx(pages, "Audit report", footer=footer("1", "3"))),
         ("new.docx", build_docx(pages, "Audit report", footer=footer("3", "3"))),
         {},
         notes=["Three pages, footer 'Page {PAGE} of {NUMPAGES}' built from Word fields.",
                "The only byte difference is the cached result of the PAGE field "
                "(Word stores whichever page it last rendered: 1 in old, 3 in new). "
                "The page numbers simply count up, so this is not a change (SPEC 3.6)."],
         decisions=["OQ-8"])

    budget_h = "Budget"
    budget_p = "The budget for the first year is 120,000 euros, split evenly across four quarters."

    def sections(with_budget):
        out = [h("Introduction"), w_para(intro), h("Timeline"), w_para(timeline_old)]
        if with_budget:
            out += [h(budget_h), w_para(budget_p)]
        return out + [h("Risks"), w_para(risks)]
    emit("docx-08-section-added", cat, "Section added", "Structure", "find-it",
         ("old.docx", build_docx(sections(False), "Visitor centre plan")),
         ("new.docx", build_docx(sections(True), "Visitor centre plan")),
         {"changes": [
             change("Heading added", "Text", 'Under "Timeline"', newValue=budget_h),
             change("Paragraph added", "Text", 'Under "Budget"', newValue=budget_p)]},
         notes=["Headings are unnumbered so the new section does not renumber the ones after it."])

    # Added in Stage 4 Part B3 (SPEC 3.7, Stage 4 decisions 34 and 41).
    plan_body = plan(timeline_old, plain_est)
    emit("docx-09-properties", cat, "Document properties", "Document properties", "find-it",
         ("old.docx", build_docx(plan_body, "Visitor centre plan", author="Ann Lee")),
         ("new.docx", build_docx(plan_body, "Visitor centre plan, second draft", author="Bo Chan")),
         {"changes": [
             change("Document property changed", "Metadata", "Whole file", property="title",
                    oldValue="Visitor centre plan", newValue="Visitor centre plan, second draft"),
             change("Document property changed", "Metadata", "Whole file", property="author",
                    oldValue="Ann Lee", newValue="Bo Chan")]},
         notes=["Same body. Only the title and the author (dc:creator) differ: one Document "
                "property changed per property, at Whole file (SPEC 3.7, Stage 4 decisions 34 and 41)."],
         decisions=["Stage 4 decisions 34, 41"])

    def dated(when, revision, editor):
        return (f'<dcterms:created xsi:type="dcterms:W3CDTF">{when}</dcterms:created>'
                f'<dcterms:modified xsi:type="dcterms:W3CDTF">{when}</dcterms:modified>'
                f"<cp:lastModifiedBy>{editor}</cp:lastModifiedBy><cp:revision>{revision}</cp:revision>")
    emit("docx-10-properties-ignored", cat, "Properties that are not compared", "Leave it alone",
         "leave-alone",
         ("old.docx", build_docx(plan_body, "Visitor centre plan", core_extra=dated("2026-01-01T00:00:00Z", 1, "Ann Lee"))),
         ("new.docx", build_docx(plan_body, "Visitor centre plan", core_extra=dated("2026-03-15T09:30:00Z", 7, "Bo Chan"))),
         {},
         notes=["Same body, title and author. Only the created and modified dates, the revision "
                "number and \"last modified by\" differ, which are never compared (Stage 4 decision 41)."],
         decisions=["Stage 4 decision 41"])


def gen_word_pictures():
    """Stage 6 Part G (SPEC Stage 6 decision 149): pictures inside Word files."""
    cat = "Word"
    h = lambda t: w_para(t, style="Heading1")
    intro = "The photos below were taken at the north entrance during the site visit."
    later = "The next visit is planned for the end of the month."
    cx, cy = 3810000, 2381250  # 300 x 187.5 pt

    def site(pictures, rid="rIdImg1", name="chart.png", size=(cx, cy)):
        body = [h("Site photos"), w_para(intro)]
        images = {}
        for k, img in enumerate(pictures):
            r = rid if k == 0 else f"rIdImg{k + 1}"
            n = name if k == 0 else f"chart{k + 1}.png"
            body.append(w_image(r, n, size[0], size[1], k + 1))
            images[r] = (n, png_bytes(img))
        body += [h("Next steps"), w_para(later)]
        return build_docx(body, "Site visit", images=images)

    emit("docx-11-image-added", cat, "Image added", "Images", "find-it",
         ("old.docx", site([CHART_A])), ("new.docx", site([CHART_A, CHART_B])),
         {"changes": [change("Image added", "Image", 'Under "Site photos"')]},
         notes=["The new file has a second picture right after the first, under the same heading. "
                "The text is the same."])
    emit("docx-12-image-removed", cat, "Image removed", "Images", "find-it",
         ("old.docx", site([CHART_A, CHART_B])), ("new.docx", site([CHART_A])),
         {"changes": [change("Image removed", "Image", 'Under "Site photos"')]},
         notes=["The old file's second picture is gone. A removed picture is located in the old file "
                "(Stage 4 decision 58)."])
    emit("docx-13-image-same-bytes-new-name", cat, "Same picture, new part name", "Leave it alone",
         "leave-alone",
         ("old.docx", site([CHART_A])),
         ("new.docx", site([CHART_A], rid="rIdPhoto7", name="image1.png")),
         {},
         notes=["The same picture bytes, stored under another media part name and relationship id. "
                "The same bytes are the same picture, so nothing changed (SPEC Stage 6 decision 149)."])
    emit("docx-14-image-resized", cat, "Image resized", "Images", "find-it",
         ("old.docx", site([CHART_A])),
         ("new.docx", site([CHART_A], size=(cx * 3 // 2, cy * 3 // 2))),
         {"changes": [change("Image resized", "Image", 'Under "Site photos"')]},
         notes=["The same picture bytes, shown at 150% (300 x 187.5 pt to 450 x 281.25 pt). "
                "One Image resized, not an Image changed (SPEC Stage 6 decision 149)."])


# --------------------------------------------------------------------------
# PDF writer
# --------------------------------------------------------------------------

A4 = (595, 842)
LETTER = (612, 792)
_metric_cache = {}


def text_width(s, size, bold=False):
    path = FONT_SANS_BOLD if bold else FONT_SANS
    if path not in _metric_cache:
        _metric_cache[path] = ImageFont.truetype(path, 1000)
    return _metric_cache[path].getlength(s) * size / 1000


def wrap(text, size, width, bold=False):
    lines, cur = [], ""
    for word in text.split():
        trial = f"{cur} {word}".strip()
        if text_width(trial, size, bold) <= width or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def pdf_str(s):
    return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def flow(blocks, x=72, top=770, bottom=72, width=451, page_h=842):
    """Lay out blocks onto pages. blocks: ('h'|'p', text) or ('break',) or
    ('p', text, {'dx': n}). Returns (pages, where) where pages is a list of op
    lists and where[i] lists the pages block i touches (1-based)."""
    pages = [[]]
    where = []
    y = top
    for b in blocks:
        if b[0] == "break":
            pages.append([])
            y = top
            where.append([])
            continue
        kind, text = b[0], b[1]
        opts = b[2] if len(b) > 2 else {}
        bold = kind == "h"
        size, lead, after = (16, 22, 10) if bold else (12, 18, 12)
        touched = []
        for line in wrap(text, size, width, bold):
            if y - lead < bottom:
                pages.append([])
                y = top
            y -= lead
            pages[-1].append(("text", x + opts.get("dx", 0), y, "F2" if bold else "F1", size, line))
            if len(pages) not in touched:
                touched.append(len(pages))
        y -= after
        where.append(touched)
    return pages, where


def build_pdf(pages, images=None, title="DiffDoc answer key", resaved=False, page_size=None,
              catalog_extra=""):
    """pages: list of op lists. ops: ('text', x, y, font, size, s),
    ('text-invisible', x, y, font, size, s) or
    ('image', name, x, y, w, h). images: {name: dict(data, w, h, cs, filter)}.
    resaved: write the objects last to first, as a re-save may (same objects,
    other bytes). page_size: in points, A4 if not given."""
    page_size = page_size or A4
    images = images or {}
    objs = {}
    objs[3] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
    objs[4] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
    objs[5] = f"<< /Title ({pdf_str(title)}) /Author (DiffDoc answer key) /Producer (DiffDoc answer key generator) >>".encode()
    nxt = 6
    img_ids = {}
    for name, im in images.items():
        filt = f" /Filter /{im['filter']}" if im.get("filter") else ""
        head = (f"<< /Type /XObject /Subtype /Image /Width {im['w']} /Height {im['h']} "
                f"/ColorSpace /{im['cs']} /BitsPerComponent 8{filt} /Length {len(im['data'])} >>\nstream\n").encode()
        objs[nxt] = head + im["data"] + b"\nendstream"
        img_ids[name] = nxt
        nxt += 1
    kids = []
    for ops in pages:
        content = []
        used = []
        for op in ops:
            if op[0] == "text":
                _, x, y, font, size, s = op
                content.append(f"BT /{font} {size} Tf {x:.2f} {y:.2f} Td ({pdf_str(s)}) Tj ET")
            elif op[0] == "text-invisible":
                # The hidden text layer of a scan: the text is there, and no one sees it.
                _, x, y, font, size, s = op
                content.append(f"BT /{font} {size} Tf 3 Tr {x:.2f} {y:.2f} Td ({pdf_str(s)}) Tj ET")
            else:
                _, name, x, y, w, h = op
                used.append(name)
                content.append(f"q {w:.2f} 0 0 {h:.2f} {x:.2f} {y:.2f} cm /{name} Do Q")
        data = "\n".join(content).encode("latin-1")
        objs[nxt] = f"<< /Length {len(data)} >>\nstream\n".encode() + data + b"\nendstream"
        xo = ""
        if used:
            xo = " /XObject << " + " ".join(f"/{n} {img_ids[n]} 0 R" for n in dict.fromkeys(used)) + " >>"
        objs[nxt + 1] = (f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {page_size[0]} {page_size[1]}] "
                         f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >>{xo} >> /Contents {nxt} 0 R >>").encode()
        kids.append(nxt + 1)
        nxt += 2
    objs[1] = f"<< /Type /Catalog /Pages 2 0 R{catalog_extra} >>".encode()
    objs[2] = f"<< /Type /Pages /Kids [{' '.join(f'{k} 0 R' for k in kids)}] /Count {len(kids)} >>".encode()

    out = bytearray(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")
    offsets = {}
    for i in (range(nxt - 1, 0, -1) if resaved else range(1, nxt)):
        offsets[i] = len(out)
        out += f"{i} 0 obj\n".encode() + objs[i] + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {nxt}\n0000000000 65535 f \n".encode()
    for i in range(1, nxt):
        out += f"{offsets[i]:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {nxt} /Root 1 0 R /Info 5 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(out)


def jpeg_xobject(img, quality=88):
    img = img.convert("RGB")
    return {"data": jpeg_bytes(img, quality), "w": img.width, "h": img.height,
            "cs": "DeviceRGB", "filter": "DCTDecode"}


def flate_xobject(img):
    """A lossless picture, as a PNG would be stored in a PDF."""
    img = img.convert("RGB")
    return {"data": zlib.compress(img.tobytes(), 9), "w": img.width, "h": img.height,
            "cs": "DeviceRGB", "filter": "FlateDecode"}


def reencoded_xobject(xobj, quality):
    """The same JPEG picture decoded and encoded again at another quality, as a re-save may do."""
    img = Image.open(io.BytesIO(xobj["data"]))
    img.load()
    return jpeg_xobject(img, quality)


def logo(kind):
    """A 40 x 40 px logo: a blue ring, or an orange diamond."""
    img = Image.new("RGB", (40, 40), (255, 255, 255))
    d = ImageDraw.Draw(img)
    if kind == "ring":
        d.ellipse((4, 4, 35, 35), outline=(30, 111, 217), width=6)
    else:
        d.polygon([(20, 3), (37, 20), (20, 37), (3, 20)], fill=(224, 123, 0))
    return img


# Paragraphs for the PDF pairs. Plain ASCII so the base-14 fonts can show them.
REPORT = [
    "The harbour bridge was inspected over three days in early spring. The team walked the full "
    "length of the deck, checked every expansion joint and photographed the underside from a boat. "
    "Weather was dry and calm, which made the work faster than planned.",
    "Most of the structure is in good condition. The steel girders show only light surface rust, "
    "and the paint system is holding well on the southern spans. The northern spans face the sea "
    "wind and need fresh paint within the next two years.",
    "Two expansion joints on the eastern approach are worn. They still move freely, but the rubber "
    "seals are cracked and let rainwater reach the bearings below. Replacing the seals is a small job "
    "that can be done at night with one lane closed.",
    "The bearings themselves were measured and found to be within the limits set by the original "
    "designers. No bearing has moved more than eleven millimetres from its recorded position, which "
    "is well inside the allowed range.",
    "Drainage is the weakest part of the bridge today. Several gullies are blocked with leaves and "
    "sand, and water collects at the kerb after heavy rain. Cleaning the gullies twice a year would "
    "solve most of the problem at very low cost.",
    "The lighting columns were tested one by one. Four lamps had failed and were replaced during "
    "the inspection. The remaining columns are sound, although the bases of three columns show "
    "early signs of corrosion and should be watched.",
    "Traffic counts taken during the inspection confirm that heavy goods vehicles now make up a "
    "larger share of the traffic than ten years ago. This does not threaten the structure, but it "
    "does mean the road surface will wear out sooner.",
    "The road surface was surveyed with a laser profiler. Rutting is visible in the slow lane on "
    "both carriageways, and a short section near the toll plaza has started to crack. Resurfacing "
    "should be planned for the summer after next.",
    "The parapets and safety barriers are complete and firmly fixed. One barrier panel was bent by "
    "a vehicle strike last winter and has a temporary repair. A permanent replacement panel has "
    "been ordered and will be fitted next month.",
    "Underneath the deck, the concrete piers were checked for cracks and spalling. Only fine "
    "hairline cracks were found, none wider than a fraction of a millimetre. These are normal for a "
    "structure of this age and need no repair.",
    "Bird nests were found on several cross beams. They cause no structural harm, but droppings "
    "speed up corrosion of the steel. Netting on the most affected beams would keep the birds away "
    "without harming them.",
    "In summary, the bridge is safe and serviceable. The work listed in this report is routine "
    "maintenance, and none of it is urgent. A full inspection should be repeated in three years, "
    "with a lighter visual check every year in between.",
]


# --------------------------------------------------------------------------
# Scanned pages
# --------------------------------------------------------------------------

# The notice the scanned pairs are made of (pdf-09 to pdf-11 and the new pairs of
# Stage 7 Part C).
NOTICE_LETTER = [("h", "Notice to residents"),
                 ("p", "Water to the east side of the village will be switched off on Tuesday "
                       "morning while a broken main is replaced."),
                 ("p", "The work starts at eight and should be finished by noon. Please fill a "
                       "kettle and a few bottles the evening before."),
                 ("p", "We are sorry for the trouble and thank you for your patience.")]


def word_rect(ops, word):
    """Where a word sits on a page, in points (the origin at the bottom left corner).

    The ops are the ops of the page. The word must be in one of the text ops. The rectangle
    is a little bigger than the word's ink, so a smudge put on it touches the word."""
    for op in ops:
        if op[0] != "text":
            continue
        _, x, y, font, size, text = op
        i = text.find(word)
        if i < 0:
            continue
        bold = font == "F2"
        wx = x + text_width(text[:i], size, bold)
        ww = text_width(word, size, bold)
        return {"x": wx - 2, "y": y - 2.5, "w": ww + 4, "h": size + 4}
    raise ValueError(f"the word {word!r} is not on the page")


def union_rect(a, b):
    """The smallest rectangle that holds both rectangles."""
    x0, y0 = min(a["x"], b["x"]), min(a["y"], b["y"])
    x1 = max(a["x"] + a["w"], b["x"] + b["w"])
    y1 = max(a["y"] + a["h"], b["y"] + b["h"])
    return {"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0}


def smear(img, rect, s, height_pt, rng):
    """Blur and grain one place of a sheet more than the rest of it.

    The rect is in points, with y from the bottom of the sheet: {'x', 'y', 'w', 'h'}. The
    rect may say how hard the mark is: 'blur' (the radius of the blur) and 'grain' (the
    divisor of the grain's darkness)."""
    x0 = max(0, round(rect["x"] * s))
    x1 = min(img.width, round((rect["x"] + rect["w"]) * s))
    y0 = max(0, round((height_pt - (rect["y"] + rect["h"])) * s))
    y1 = min(img.height, round((height_pt - rect["y"]) * s))
    if x1 - x0 < 4 or y1 - y0 < 4:
        return img
    region = img.crop((x0, y0, x1, y1)).filter(ImageFilter.GaussianBlur(rect.get("blur", 3.5)))
    grain = Image.frombytes("L", region.size, rng.randbytes(region.width * region.height)).point(
        lambda v: v // rect.get("grain", 9))
    img.paste(ImageChops.subtract(region, grain), (x0, y0))
    return img


def scan_render(ops, seed, width_pt, height_pt, dpi=200, angle=0.35, blur=0.7, noise_div=14, speckles=400,
                smudges=()):
    """Draw the text ops on a grey sheet and make it look like a scan: skew, blur, noise, speckles.

    The ops are in points, with y from the bottom of the sheet. The sheet is as big as
    width_pt x height_pt. A smudge is a place on the sheet that is blurred and grained more
    than the rest of it, as a thumbprint or a wet blot on the paper: it is put on the sheet
    before the skew, so it turns with the page, as a mark on the paper does.
    Returns the picture (Pillow)."""
    rng = random.Random(seed)
    s = dpi / 72
    w, h = round(width_pt * s), round(height_pt * s)
    img = Image.new("L", (w, h), 248)
    d = ImageDraw.Draw(img)
    fonts = {}
    for op in ops:
        _, x, y, font, size, text = op
        key = (font, size)
        if key not in fonts:
            fonts[key] = ImageFont.truetype(FONT_SANS_BOLD if font == "F2" else FONT_SANS, round(size * s))
        d.text((x * s, (height_pt - y) * s), text, font=fonts[key], fill=25, anchor="ls")
    if smudges:
        # The mark has its own noise, so the rest of the scan is the same with or without it.
        mark_rng = random.Random(seed + 99991)
        for smudge in smudges:
            img = smear(img, smudge, s, height_pt, mark_rng)
    img = img.rotate(angle, resample=Image.BICUBIC, fillcolor=248)
    img = img.filter(ImageFilter.GaussianBlur(blur))
    noise = Image.frombytes("L", (w, h), rng.randbytes(w * h)).point(lambda v: v // noise_div)
    img = ImageChops.subtract(img, noise)
    d = ImageDraw.Draw(img)
    for _ in range(speckles):
        px, py = rng.randrange(w), rng.randrange(h)
        d.point((px, py), fill=rng.randrange(80, 200))
    return img


def scan_xobject(img, quality=72):
    """The picture as a PDF image: a greyscale JPEG, as a scanner's picture is."""
    return {"data": jpeg_bytes(img, quality), "w": img.width, "h": img.height,
            "cs": "DeviceGray", "filter": "DCTDecode"}


def scan_page(ops, seed, dpi=200, angle=0.35, blur=0.7, noise_div=14, speckles=400, smudges=()):
    """Render text ops as a noisy greyscale scan and return a page op list + image."""
    img = scan_render(ops, seed, A4[0], A4[1], dpi=dpi, angle=angle, blur=blur,
                      noise_div=noise_div, speckles=speckles, smudges=smudges)
    return [("image", "Scan", 0, 0, A4[0], A4[1])], {"Scan": scan_xobject(img)}


def scanned_pdf(ops, seed, angle=0.35, **style):
    """A one-page PDF of a scanned page: the picture of the page, and no text of its own."""
    page, imgs = scan_page(ops, seed, angle=angle, **style)
    return build_pdf([page], images=imgs, title="Scanned document")


def scanned_pages_pdf(page_ops, seeds, angles, blurs=None):
    """A PDF of scanned pages: each page is a picture of the page, and no text of its own.

    Every page is its own scan: its own seed (so its own noise and speckles), its own skew
    and its own blur, so no two pages of the file are the same picture."""
    ops, images = [], {}
    for k, (page, seed) in enumerate(zip(page_ops, seeds), 1):
        name = f"Scan{k}"
        blur = 0.7 if blurs is None else blurs[k - 1]
        images[name] = scan_xobject(scan_render(page, seed, A4[0], A4[1], angle=angles[k - 1], blur=blur))
        ops.append([("image", name, 0, 0, A4[0], A4[1])])
    return build_pdf(ops, images=images, title="Scanned document")


def invisible_text(ops):
    """The text ops as text no one can see: the hidden text layer of a scan."""
    return [(("text-invisible",) + op[1:]) if op[0] == "text" else op for op in ops]


# --------------------------------------------------------------------------
# PDF
# --------------------------------------------------------------------------

def gen_pdf():
    cat = "PDF"
    R = REPORT

    # 1. Text edited on page 2
    blocks = [("h", "Harbour bridge inspection")] + [("p", p) for p in R]
    edit_i = 12  # REPORT[11] is block 12, on page 2
    old_text = R[11]
    new_text = R[11].replace("repeated in three years", "repeated in five years")
    new_blocks = blocks[:]
    new_blocks[edit_i] = ("p", new_text)
    old_pages, where = flow(blocks)
    new_pages, where_new = flow(new_blocks)
    assert where == where_new and len(old_pages) == 2 and where[edit_i] == [2], where
    emit("pdf-01-text-edited", cat, "Text edited", "Baseline", "find-it",
         ("old.pdf", build_pdf(old_pages)), ("new.pdf", build_pdf(new_pages)),
         {"changes": [change("Text changed", "Text", "Page 2", oldValue=old_text,
                             newValue=new_text, wordsRemoved=["three"], wordsAdded=["five"])]})

    # 2. Reflow: same text, bigger bottom margin pushes lines onto page 2
    blocks = [("h", "Harbour bridge inspection")] + [("p", p) for p in R]

    def splits_mid_paragraph(bottom):
        pages, where = flow(blocks, bottom=bottom)
        return len(pages) == 2 and [1, 2] in where, pages

    # Smallest bottom margins where both files break inside a paragraph,
    # with new breaking at least two lines earlier than old.
    old_bottom = next(b for b in range(72, 200, 4) if splits_mid_paragraph(b)[0])
    new_bottom = next(b for b in range(old_bottom + 36, 300, 4) if splits_mid_paragraph(b)[0])
    old_pages, new_pages = splits_mid_paragraph(old_bottom)[1], splits_mid_paragraph(new_bottom)[1]
    assert len(old_pages[0]) - len(new_pages[0]) >= 2
    emit("pdf-02-text-reflowed", cat, "Text reflowed onto the next page", "Leave it alone",
         "leave-alone", ("old.pdf", build_pdf(old_pages)), ("new.pdf", build_pdf(new_pages)),
         {},
         notes=["Identical text. The new file has a larger bottom margin, so the last lines "
                "of page 1 flow onto page 2. A paragraph is split across the page break in "
                "both files, at different points. Both files have 2 pages."])

    # 3. Two columns, drawn right column first so naive extraction scrambles them
    col_w = (451 - 20) / 2
    left = [R[0], R[1], R[2]]
    right = [R[3], R[4], R[5]]
    l_edit = left[1].replace("two years", "three years")
    r_edit = right[0].replace("eleven millimetres", "nine millimetres")

    def two_col(lp, rp):
        title, _ = flow([("h", "Inspection summary")])
        lpages, _ = flow([("p", p) for p in lp], x=72, top=730, width=col_w)
        rpages, _ = flow([("p", p) for p in rp], x=72 + col_w + 20, top=730, width=col_w)
        assert len(lpages) == len(rpages) == 1
        return [rpages[0] + title[0] + lpages[0]]
    emit("pdf-03-two-columns", cat, "Two columns", "Reading order", "find-it",
         ("old.pdf", build_pdf(two_col(left, right))),
         ("new.pdf", build_pdf(two_col([left[0], l_edit, left[2]], [r_edit, right[1], right[2]]))),
         {"ordered": True,
          "changes": [
              change("Text changed", "Text", "Page 1", oldValue=left[1], newValue=l_edit,
                     wordsRemoved=["two"], wordsAdded=["three"]),
              change("Text changed", "Text", "Page 1", oldValue=right[0], newValue=r_edit,
                     wordsRemoved=["eleven"], wordsAdded=["nine"])]},
         notes=["One page, two columns. The content stream draws the right column first, "
                "then the title, then the left column, so the reader must rebuild reading order.",
                "Changes must come out in reading order: left column edit first, then right column."])

    # 4. Page added
    sections = [("Deck", R[0]), ("Steelwork", R[1]), ("Joints", R[2]), ("Bearings", R[3])]
    extra = ("Appendix: weather log", "Temperatures stayed between eight and fourteen degrees and "
             "no rain fell on any of the three inspection days. Wind speed never rose above a "
             "gentle breeze, so the boat survey went ahead as planned.")

    def paged(secs):
        blocks = []
        for i, (t, p) in enumerate(secs):
            if i:
                blocks.append(("break",))
            blocks += [("h", t), ("p", p)]
        pages, _ = flow(blocks)
        assert len(pages) == len(secs)
        return pages
    three = sections[:3]
    emit("pdf-04-page-added", cat, "Page added", "Pages", "find-it",
         ("old.pdf", build_pdf(paged(three))),
         ("new.pdf", build_pdf(paged(three[:2] + [extra] + three[2:]))),
         {"changes": [change("Page added", "Page", "Page 3", newValue=extra[0])]},
         notes=["Old has 3 pages, new has 4. The new page 3 is inserted between the old pages 2 and 3."])

    # 5. Pages reordered: old A B C D, new A D B C
    reordered = [sections[0], sections[3], sections[1], sections[2]]
    emit("pdf-05-pages-reordered", cat, "Pages reordered", "Page moves", "find-it",
         ("old.pdf", build_pdf(paged(sections))), ("new.pdf", build_pdf(paged(reordered))),
         {"changes": [change("Page moved", "Page", "Page 2", oldLocation="Page 4",
                             newLocation="Page 2", oldValue=sections[3][0], newValue=sections[3][0])]},
         notes=["Old order Deck, Steelwork, Joints, Bearings. New order Deck, Bearings, "
                "Steelwork, Joints. Only the Bearings page moved; the others keep their "
                "relative order. No text change may be reported."])

    # 6. Image swapped on page 2
    def with_image(img):
        p1, _ = flow([("h", "Harbour bridge inspection"), ("p", R[0]), ("p", R[1])])
        p2, _ = flow([("h", "Traffic"), ("p", R[6])])
        p2[0].append(("image", "Chart", 72, 420, 300, 187.5))
        p2[0].append(("text", 72, 400, "F1", 10, "Figure 1: Vehicles per hour."))
        return build_pdf([p1[0], p2[0]], images={"Chart": jpeg_xobject(img)})
    emit("pdf-06-image-swapped", cat, "Image swapped on one page", "Images", "find-it",
         ("old.pdf", with_image(CHART_A)), ("new.pdf", with_image(CHART_B)),
         {"changes": [change("Image changed", "Image", "Page 2")]},
         notes=["Same position and size on page 2, different picture."])

    # 16 to 19, 22: images on a page (Stage 6 Part D, docs/STAGE6_PLAN.md section 5).
    # One page of text with the chart below it; the chart's box is what changes.
    def chart_page(boxes, xobj):
        p, _ = flow([("h", "Traffic"), ("p", R[6])])
        for box in boxes:
            p[0].append(("image", "Chart", *box))
        return build_pdf([p[0]], images={"Chart": xobj} if boxes else None)
    chart = jpeg_xobject(CHART_A)
    at = (72, 420, 300, 187.5)  # x, y (bottom), width, height, in points
    emit("pdf-16-image-added", cat, "Image added", "Images", "find-it",
         ("old.pdf", chart_page([], chart)), ("new.pdf", chart_page([at], chart)),
         {"changes": [change("Image added", "Image", "Page 1")]},
         notes=["A one-page report. The new file has a chart below the paragraph; the old file "
                "has none. The text is the same."])
    emit("pdf-17-image-moved", cat, "Image moved", "Images", "find-it",
         ("old.pdf", chart_page([at], chart)), ("new.pdf", chart_page([(72, 320, 300, 187.5)], chart)),
         {"changes": [change("Image moved", "Image", "Page 1", oldLocation="Page 1", newLocation="Page 1")]},
         notes=["The same picture (the same image object, the same pixels), drawn 100 pt lower on "
                "the same page, at the same size. One Image moved, not an Image changed."])
    emit("pdf-18-image-resized", cat, "Image resized", "Images", "find-it",
         ("old.pdf", chart_page([(72, 450, 200, 125)], chart)),
         ("new.pdf", chart_page([(72, 387.5, 300, 187.5)], chart)),
         {"changes": [change("Image resized", "Image", "Page 1")]},
         notes=["The same picture drawn at 150% (200 x 125 pt to 300 x 187.5 pt), its top left "
                "corner where it was. One Image resized, not an Image moved or changed."])
    emit("pdf-19-image-recompressed", cat, "Image recompressed", "Leave it alone", "leave-alone",
         ("old.pdf", chart_page([at], chart)), ("new.pdf", chart_page([at], reencoded_xobject(chart, 90))),
         {},
         notes=["The same chart at the same place. The old file stores it as a JPEG at quality 88, "
                "as every PDF picture of the answer key; the new file has that JPEG decoded and "
                "encoded again at quality 90, so the stored bytes and the decoded pixels differ "
                "slightly. Nothing to report at the default sensitivity (owner decision, Stage 6 "
                "Part D, 2026-11-05)."])

    def logo_page(kind):
        p, _ = flow([("h", "Harbour bridge inspection"), ("p", R[0]), ("p", R[1]), ("p", R[2])],
                    top=700, page_h=LETTER[1])
        p[0].append(("image", "Logo", 520, 730, 40, 40))
        return build_pdf([p[0]], images={"Logo": flate_xobject(logo(kind))}, page_size=LETTER)
    emit("pdf-22-small-logo-swapped", cat, "Image swapped on one page", "Images", "find-it",
         ("old.pdf", logo_page("ring")), ("new.pdf", logo_page("diamond")),
         {"changes": [change("Image changed", "Image", "Page 1")]},
         notes=["A US Letter page of text with a 40 x 40 px logo in the top right corner, drawn "
                "40 x 40 pt. The logo is swapped for another of the same size. A 32 x 32 thumbnail "
                "of the page hardly sees it (SPEC Stage 6 decision 132); the image hash does."])

    # 7. Layout shifted: one paragraph block moves 36 pt to the right, same line breaks
    def shifted(dx):
        pages, _ = flow([("h", "Harbour bridge inspection"), ("p", R[0]),
                         ("p", R[1], {"dx": dx}), ("p", R[2])])
        return pages
    emit("pdf-07-layout-shifted", cat, "Layout shifted", "Layout", "find-it",
         ("old.pdf", build_pdf(shifted(0))), ("new.pdf", build_pdf(shifted(36))),
         {"changes": [change("Page layout changed", "Page", "Page 1")]},
         notes=["The second paragraph on page 1 is drawn 36 pt further right. "
                "Its words and line breaks are unchanged."])

    # 20. Page size changed: A4 to US Letter, the same text at the same place on the stored page (Stage 6 Part E).
    two = paged(sections[:2])
    emit("pdf-20-page-size-changed", cat, "Page size changed", "Layout", "find-it",
         ("old.pdf", build_pdf(two)), ("new.pdf", build_pdf(two, page_size=LETTER)),
         {"changes": [change("Page layout changed", "Page", "Page 1",
                             oldValue="595 × 842 pt", newValue="612 × 792 pt"),
                      change("Page layout changed", "Page", "Page 2",
                             oldValue="595 × 842 pt", newValue="612 × 792 pt")]},
         notes=["Two pages, A4 (595 x 842 pt) in the old file and US Letter (612 x 792 pt) in the new. "
                "The words, fonts and line breaks are the same, written at the same points from the "
                "bottom left of the page. One Page layout changed per page, as SPEC Stage 6 decision 134 "
                "(plan decision 4) gives one card per page; each card carries the drawn page size in whole points, "
                "old and new, and the cards share one group (decision 147, owner decision 2026-11-05). "
                "The headings differ page to page, so none is a header on the shorter page (decision 75)."])

    # 8. Header and footer edited on a 3-page document
    def hf(header, footer):
        pages = paged(sections[:3])
        for n, ops in enumerate(pages, 1):
            ops.append(("text", 72, 805, "F1", 9, header))
            ops.append(("text", 72, 40, "F1", 9, f"{footer} | Page {n} of 3"))
        return pages
    old_h, new_h = "Northwind Ltd | Quarterly report", "Northwind Ltd | Annual report"
    old_f, new_f = "Confidential", "Internal use"
    emit("pdf-08-header-footer-edited", cat, "Header and footer edited", "Headers", "find-it",
         ("old.pdf", build_pdf(hf(old_h, old_f))), ("new.pdf", build_pdf(hf(new_h, new_f))),
         {"changes": [
             change("Header changed", "Text", "Header, page 1", oldValue=old_h,
                    newValue=new_h, runsThroughout=True),
             change("Footer changed", "Text", "Footer, page 1",
                    oldValue=f"{old_f} | Page 1 of 3", newValue=f"{new_f} | Page 1 of 3",
                    runsThroughout=True)]},
         notes=["The same header and footer edit repeats on all 3 pages. Each is one change, "
                "located at the first page and marked as running throughout (SPEC 3.6).",
                "Page numbers count up 1, 2, 3 in both files and are not a change."])

    # 12, 13, 14, 15, 21, 23: pages (Stage 6 Part C2, docs/STAGE6_PLAN.md section 5)
    emit("pdf-12-page-removed", cat, "Page removed", "Pages", "find-it",
         ("old.pdf", build_pdf(paged(sections))), ("new.pdf", build_pdf(paged(sections[:1] + sections[2:]))),
         {"changes": [change("Page removed", "Page", "Page 2", oldValue=sections[1][0])]},
         notes=["Old has 4 pages, new has 3: the Steelwork page (old page 2) is gone. One change; "
                "its paragraphs are not listed (SPEC 3.5)."])
    swapped = [sections[0], sections[2], sections[1], sections[3]]
    emit("pdf-13-two-pages-swapped", cat, "Two pages swapped", "Page moves", "find-it",
         ("old.pdf", build_pdf(paged(sections))), ("new.pdf", build_pdf(paged(swapped))),
         {"changes": [change("Page moved", "Page", "Page 2", oldLocation="Page 3",
                             newLocation="Page 2", oldValue=sections[2][0], newValue=sections[2][0])]},
         notes=["Old order Deck, Steelwork, Joints, Bearings. New order Deck, Joints, Steelwork, "
                "Bearings. Either page could be the one that moved; one Page moved is reported, "
                "the later page (Joints, old page 3), as SPEC Stage 3 decision 12 reports the later "
                "copy. Not two moves, no text change."])
    emit("pdf-14-resaved-same", cat, "Re-saved, same content", "Leave it alone", "leave-alone",
         ("old.pdf", build_pdf(paged(sections))), ("new.pdf", build_pdf(paged(sections), resaved=True)),
         {},
         notes=["The same objects written in the opposite order, as a re-save may: the bytes "
                "differ, the pages do not."])
    emit("pdf-15-blank-page-added", cat, "Blank page added", "Pages", "find-it",
         ("old.pdf", build_pdf(paged(three))), ("new.pdf", build_pdf(paged(three)[:1] + [[]] + paged(three)[1:])),
         {"changes": [change("Page added", "Page", "Page 2")]},
         notes=["A page with nothing on it is inserted after page 1. It has no text, so its card "
                "has no value. The no-text notice of SPEC decision 83 is gone (Stage 7 Part F): "
                "the pages are read from a scan now."])
    joints_edited = (sections[2][0], sections[2][1].replace("at night with one lane closed",
                                                            "at night with both lanes closed"))
    emit("pdf-23-edited-page-in-run", cat, "Edited page between equal pages", "Pages", "find-it",
         ("old.pdf", build_pdf(paged(sections))),
         ("new.pdf", build_pdf(paged(sections[:2] + [joints_edited] + sections[3:]))),
         {"changes": [change("Text changed", "Text", "Page 3", oldValue=sections[2][1],
                             newValue=joints_edited[1], wordsRemoved=["one", "lane"], wordsAdded=["both", "lanes"])]},
         notes=["Page 3 of 4 has one sentence edited; pages 1, 2 and 4 are equal. The page pairs "
                "with its old self (SPEC Stage 6 decision 133), so this is one Text changed, not a "
                "Page removed plus a Page added."])
    def numbered(secs):
        pages = paged(secs)
        for n, ops in enumerate(pages, 1):
            ops.append(("text", 72, 40, "F1", 9, f"Page {n} of {len(pages)}"))
        return pages
    emit("pdf-21-page-numbers-insert", cat, "Page added", "Pages", "find-it",
         ("old.pdf", build_pdf(numbered(sections))),
         ("new.pdf", build_pdf(numbered(sections[:2] + [extra] + sections[2:]))),
         {"changes": [change("Page added", "Page", "Page 3", newValue=extra[0]),
                      change("Footer changed", "Text", "Footer, page 1", oldValue="Page 1 of 4",
                             newValue="Page 1 of 5", runsThroughout=True)]},
         notes=["Every page has the footer \"Page N of M\". Old has 4 pages \"of 4\"; new has a "
                "page inserted after page 2, so 5 pages \"of 5\". One Page added. The page numbers "
                "count up and are no change, but the total changed on every page, which is one "
                "Footer changed at the first page, running throughout (SPEC 3.6, decision 75). "
                "The pages after the inserted one pair with their old selves: no Page moved, no "
                "Text changed."])

    # 24, 25: slides, short pages (Stage 6 Part C2 T2). 12 slides of 8 to 12 words: a heading and one line.
    slides = [("Project goals", "Reduce inspection time by a third this year"),
              ("Current state", "Two crews cover forty bridges every spring"),
              ("Main problem", "Paper forms are retyped by hand each week"),
              ("Proposal", "Tablets with offline forms for every crew"),
              ("Costs", "Twelve tablets and one licence cost nine thousand"),
              ("Timeline", "Pilot in March, all crews by June"),
              ("Risks", "Battery life in cold weather and lost devices"),
              ("Training", "One morning session per crew before the pilot"),
              ("Measures", "Hours per inspection and forms needing correction"),
              ("Owners", "Fleet team for devices, engineers for forms"),
              ("Decision needed", "Approve the pilot budget at this meeting"),
              ("Questions", "Contact the inspection office with any questions")]
    assert all(8 <= len(f"{h} {t}".split()) <= 12 for h, t in slides)
    costs = ("Costs", "Fifteen tablets and two licences cost eleven thousand")
    training = ("Training", "Two afternoon sessions per crew after the pilot")
    support = ("Support", "Help desk answers device problems within one day")
    edited = slides[:4] + [costs] + slides[5:]
    emit("pdf-24-slides-edit-and-insert", cat, "Page added", "Pages", "find-it",
         ("old.pdf", build_pdf(paged(slides))),
         ("new.pdf", build_pdf(paged(edited[:8] + [support] + edited[8:]))),
         {"changes": [change("Text changed", "Text", "Page 5", oldValue=slides[4][1], newValue=costs[1],
                             wordsRemoved=["Twelve", "one", "licence", "nine"],
                             wordsAdded=["Fifteen", "two", "licences", "eleven"]),
                      change("Page added", "Page", "Page 9", newValue=support[0])]},
         notes=["Twelve slides, each a heading and one short line (8 to 10 words). Slide 5's line "
                "is edited and a new slide is inserted after slide 8. One Text changed on slide 5 "
                "and one Page added (slide 9, showing its own heading); headings stay paragraphs of "
                "their own and are never joined to the line before them across a page break."])
    emit("pdf-25-slides-edit-next-to-insert", cat, "Page added", "Pages", "find-it",
         ("old.pdf", build_pdf(paged(slides))),
         ("new.pdf", build_pdf(paged(slides[:7] + [training, support] + slides[8:]))),
         {"changes": [change("Text changed", "Text", "Page 8", oldValue=slides[7][1], newValue=training[1],
                             wordsRemoved=["One", "morning", "session", "before"],
                             wordsAdded=["Two", "afternoon", "sessions", "after"]),
                      change("Page added", "Page", "Page 9", newValue=support[0])]},
         notes=["The same twelve slides. Slide 8's line is edited and a new slide is inserted right "
                "after it. Slide 8 pairs with its old self by shared words (SPEC decision 133), so "
                "one Text changed on slide 8 and one Page added (slide 9), not Page removed plus "
                "Page added."])

    # 9-11. Scans
    letter = NOTICE_LETTER
    letter_new = letter[:]
    letter_new[1] = ("p", letter[1][1].replace("Tuesday", "Thursday"))
    lo, _ = flow(letter)
    ln, _ = flow(letter_new)
    assert len(lo) == len(ln) == 1

    def scanned(ops, seed, angle):
        page, imgs = scan_page(ops, seed, angle=angle)
        return build_pdf([page], images=imgs, title="Scanned document")
    scan_change = change("Text changed", "Text", "Page 1", oldValue=letter[1][1],
                         newValue=letter_new[1][1], wordsRemoved=["Tuesday"],
                         wordsAdded=["Thursday"], markers=["Read from a scan"])
    emit("pdf-09-scanned-text-edited", cat, "Scanned, text edited", "OCR", "find-it",
         ("old.pdf", scanned(lo[0], 1, 0.35)), ("new.pdf", scanned(ln[0], 2, -0.25)),
         {"changes": [scan_change], "notices": [SCAN_NOTICE]},
         notes=["Both files are image-only scans with no text layer. One word differs."])
    emit("pdf-10-scanned-unchanged", cat, "Scanned both sides, unchanged", "Leave it alone",
         "leave-alone", ("old.pdf", scanned(lo[0], 3, 0.35)), ("new.pdf", scanned(lo[0], 4, -0.3)),
         {"notices": [SCAN_NOTICE]},
         notes=["Same text scanned twice with different skew, blur noise and speckles."])
    emit("pdf-11-scanned-vs-digital", cat, "Scanned against digital", "Mixed", "find-it",
         # Same title as the scan, so the only difference is the text (2026-10-11).
         ("old.pdf", build_pdf(lo, title="Scanned document")), ("new.pdf", scanned(ln[0], 5, 0.3)),
         {"changes": [scan_change], "notices": [SCAN_NOTICE]},
         notes=["Old is a normal digital PDF with a text layer. New is an image-only scan of "
                "the same layout with one word changed."])


# --------------------------------------------------------------------------
# The A0 pair (Stage 10 Part E2): a page of A0 size with a small picture change
# --------------------------------------------------------------------------

A0 = (2384, 3370)  # 841 x 1189 mm, in points (72 per inch)


def gen_pdf_a0():
    """A page of A0 size with a picture on it, and a new page whose picture has a
    small change: about 2% of the page's width. The pair proves that the cap on a
    drawn page (4,000 pixels on the longer side, Stage 10 Part E2, plan decision 11)
    does not hide a small change."""
    cat = "PDF"

    def page(chart):
        ops, _ = flow([("h", "Harbour bridge inspection"), ("p", REPORT[0])],
                      x=200, top=3000, bottom=200, width=2000, page_h=A0[1])
        ops[0].append(("image", "Chart", 900, 2000, 400, 250))
        return build_pdf([ops[0]], images={"Chart": jpeg_xobject(chart)}, page_size=A0)

    # The change: a square of 48 points, about 2% of the page's width (2,384 points).
    changed = CHART_A.copy()
    ImageDraw.Draw(changed).rectangle([340, 30, 388, 78], fill="#e07b00")

    emit("pdf-a0-small-change", cat, "A0 page with a small picture change", "Images", "find-it",
         ("old.pdf", page(CHART_A)), ("new.pdf", page(changed)),
         {"changes": [change("Image changed", "Image", "Page 1")]},
         notes=["One page of A0 size (841 x 1189 mm, 2,384 x 3,370 points) with a chart on it. "
                "The new file's chart has a small change: a square of 48 points, about 2% of "
                "the page's width. A page that size is drawn at most 4,000 pixels on its longer "
                "side (Stage 10 Part E2, plan decision 11), and the change is still found."],
         decisions=["Stage 10 decision 193"])


# --------------------------------------------------------------------------
# The new scanned pairs (Stage 7 Part C, docs/STAGE7_PLAN.md section 5)
# --------------------------------------------------------------------------

def gen_pdf_scans():
    """The six new scanned pairs of Stage 7 Part C (plan section 5).

    pdf-28 (the refusal) belongs to Part F and is not made here."""
    cat = "PDF"
    letter = NOTICE_LETTER
    letter_new = letter[:]
    letter_new[1] = ("p", letter[1][1].replace("Tuesday", "Thursday"))
    lo, _ = flow(letter)
    ln, _ = flow(letter_new)
    assert len(lo) == len(ln) == 1
    # The word that changes, and the change it makes.
    word_change = dict(oldValue=letter[1][1], newValue=letter_new[1][1],
                       wordsRemoved=["Tuesday"], wordsAdded=["Thursday"])
    # A scan with more blur and more speckles than pdf-09's: the words are read, but some of
    # them (the speckles, and the heading) are read with less certainty.
    blurred = dict(blur=1.5, speckles=800)
    # Heavier still, for pdf-31.
    noisy = dict(blur=1.7, noise_div=11, speckles=1200)

    # pdf-26-mixed-page: a page with digital text and a scanned picture.
    # The picture is compared as a picture (SPEC decision 146), so a change in it is one
    # Image changed card. Its words are not read, so they are not compared as words.
    pic_box = (72, 300, 320, 160)

    def picture_ops(lines, height, size=11):
        """Text ops inside a picture: y from the bottom of the picture."""
        ops = []
        y = height - 20
        for text, bold in lines:
            ops.append(("text", 14, y, "F2" if bold else "F1", size, text))
            y -= size * 1.8
        return ops

    def scanned_picture(lines, seed, box, angle=0.35):
        """A scanned-looking picture of the given lines, for the given box."""
        img = scan_render(picture_ops(lines, box[3]), seed, box[2], box[3], angle=angle)
        return scan_xobject(img)

    pic_lines = [("Copy of the notice", True),
                 ("Water will be off on Tuesday", False),
                 ("while the main is replaced.", False)]
    pic_lines_new = [pic_lines[0], ("Water will be off on Thursday", False), pic_lines[2]]
    digital = [("h", "Notice to residents"), ("p", letter[1][1])]
    digital_new = [("h", "Notice to residents"), ("p", letter_new[1][1])]

    def mixed_page(digital_blocks):
        pages, _ = flow(digital_blocks)
        assert len(pages) == 1
        pages[0].append(("image", "Scan", *pic_box))
        return pages[0]

    emit("pdf-26-mixed-page", cat, "Page with digital text and a scan", "OCR", "find-it",
         ("old.pdf", build_pdf([mixed_page(digital)],
                               images={"Scan": scanned_picture(pic_lines, 21, pic_box)})),
         ("new.pdf", build_pdf([mixed_page(digital_new)],
                               images={"Scan": scanned_picture(pic_lines_new, 22, pic_box)})),
         {"changes": [change("Text changed", "Text", "Page 1", **word_change),
                      change("Image changed", "Image", "Page 1")]},
         notes=["The page has text of its own and a picture of a scan. The text is compared as "
                "text, and the picture as a picture (SPEC decision 146), so the change in the "
                "picture is one Image changed card. The words in the picture are never read."])

    # pdf-27-low-confidence: a blurred, speckled scan with one real word change.
    # The changed word lies under a blot on the paper, so the reader is not sure of it: the
    # real engine (createNodeOcrEngine) reads Tuesday with 48 and Thursday with 59 per cent,
    # both under the 70 per cent cut-off, so the change is marked "Unsure" as well as
    # "Read from a scan". The rest of the page is read as it was: 55 of the 62 words on the
    # old side and 55 of the 64 on the new one are above 85 per cent.
    blot = union_rect(word_rect(lo[0], "Tuesday"), word_rect(ln[0], "Thursday"))
    blot.update({"blur": 2.2, "grain": 8})
    emit("pdf-27-low-confidence", cat, "Blurred scan with one change", "OCR", "find-it",
         ("old.pdf", scanned_pdf(lo[0], 23, 0.35, smudges=[blot], **blurred)),
         ("new.pdf", scanned_pdf(ln[0], 24, -0.3, smudges=[blot], **blurred)),
         {"changes": [change("Text changed", "Text", "Page 1",
                             markers=["Read from a scan", "Unsure"], **word_change)],
          "notices": [SCAN_NOTICE]},
         notes=["The same notice, scanned twice with more blur and more speckles than "
                "pdf-09, with one word changed. The changed word lies under a blot on the "
                "paper, so the reader is not sure of it: the changed word is read with 48 per "
                "cent confidence on the old side (Tuesday) and 59 on the new one (Thursday), "
                "both under the 70 per cent cut-off, so the change is marked \"Unsure\" as "
                "well as \"Read from a scan\". The rest of the page is read as before: most "
                "of its words are above 85 per cent."])

    # pdf-29-scanned-page-turned: the same scan turned 90 degrees on the new side.
    turned_img = scan_render(ln[0], 25, A4[0], A4[1], angle=0.35).rotate(-90, expand=True)
    turned = scan_xobject(turned_img)
    turned_h = round(A4[0] * turned["h"] / turned["w"], 2)
    turned_box = (0, round((A4[1] - turned_h) / 2, 2), A4[0], turned_h)
    emit("pdf-29-scanned-page-turned", cat, "Scan turned 90 degrees", "OCR", "find-it",
         ("old.pdf", scanned_pdf(lo[0], 25, 0.35)),
         ("new.pdf", build_pdf([[("image", "Scan", *turned_box)]], images={"Scan": turned},
                               title="Scanned document")),
         {"changes": [change("Text changed", "Text", "Page 1",
                             markers=["Read from a scan"], **word_change)],
          "notices": [SCAN_NOTICE]},
         notes=["The new file is the same scan turned 90 degrees, with one word changed. The "
                "page is the same size in both files, so the page itself did not change. The "
                "page is read in the orientation that reads best (plan decision 13)."])

    # pdf-30-scanned-pages-added: three scanned pages, one added on the new side.
    # Every page of both files is its own scan, and the new file is a fresh scan of the same
    # pages: its own noise, speckles, skew and blur, so pages 1 and 3 are the same pages but
    # not the same picture (a rescan of the paper).
    sections = [("Deck", "The deck surface was walked from the north end to the south end "
                         "and checked for cracks."),
                ("Steelwork", "The steel girders were examined for rust and the paint was "
                              "found to be sound."),
                ("Joints", "Two expansion joints on the eastern approach are worn but still "
                           "move freely.")]
    steelwork_new = ("Steelwork", "The steel girders were examined for rust and the paint was "
                                  "found to be worn.")
    added = ("Bearings", "The bearings were measured and found to be within the limits set by "
                         "the original designers.")

    def section_pages(secs):
        pages = []
        for title, body in secs:
            p, _ = flow([("h", title), ("p", body)])
            assert len(p) == 1
            pages.append(p[0])
        return pages

    emit("pdf-30-scanned-pages-added", cat, "Page added to a scan", "OCR", "find-it",
         ("old.pdf", scanned_pages_pdf(section_pages(sections), [31, 32, 33], [0.35, -0.3, 0.25],
                                       [0.7, 0.75, 0.65])),
         ("new.pdf", scanned_pages_pdf(section_pages([sections[0], steelwork_new, sections[2],
                                                      added]),
                                       [36, 37, 38, 39], [0.29, -0.24, 0.20, 0.28],
                                       [0.72, 0.68, 0.7, 0.74])),
         {"changes": [change("Text changed", "Text", "Page 2",
                             oldValue=sections[1][1], newValue=steelwork_new[1],
                             wordsRemoved=["sound"], wordsAdded=["worn"],
                             markers=["Read from a scan"]),
                      change("Page added", "Page", "Page 4", newValue=added[0])],
          "notices": [SCAN_NOTICE]},
         notes=["Three scanned pages in the old file, four in the new one: a fourth page is "
                "added at the end, and page 2 is edited as well. Every page of the new file "
                "is a fresh scan of the same page, with its own noise, speckles, skew and "
                "blur, so pages 1 and 3 are the same pages but not the same picture. The "
                "engine cannot pair them yet: it pairs the pages of two PDFs by the picture "
                "fingerprint of each page, and two scans of one page have two "
                "fingerprints (the gap Part D closes)."])

    # pdf-31-scanned-noise-only: the same text scanned twice with heavier noise than pdf-10.
    emit("pdf-31-scanned-noise-only", cat, "Noisy scan, nothing changed", "Leave it alone",
         "leave-alone",
         ("old.pdf", scanned_pdf(lo[0], 41, 0.35, **noisy)),
         ("new.pdf", scanned_pdf(lo[0], 42, -0.3, **noisy)),
         {"notices": [SCAN_NOTICE]},
         notes=["The same text scanned twice with heavier noise than pdf-10: more blur, more "
                "grain and more speckles. Nothing changed, so nothing is reported. This is the "
                "pair the look-alike list is tuned on (plan section 5)."])

    # pdf-32-scan-with-text-layer: a scan that already has a hidden text layer.
    layer_scan = scan_xobject(scan_render(lo[0], 51, A4[0], A4[1], angle=0.35))

    def layered(page_ops):
        """The picture of the scan, with the text of the page under it, unseen."""
        return [("image", "Scan", 0, 0, A4[0], A4[1])] + invisible_text(page_ops)

    emit("pdf-32-scan-with-text-layer", cat, "Scan with a hidden text layer", "OCR", "find-it",
         ("old.pdf", build_pdf([layered(lo[0])], images={"Scan": layer_scan},
                               title="Scanned document")),
         ("new.pdf", build_pdf([layered(ln[0])], images={"Scan": layer_scan},
                               title="Scanned document")),
         {"changes": [change("Text changed", "Text", "Page 1", **word_change)]},
         notes=["Both files are scans of the same page with a hidden text layer under the "
                "picture. One word of the text layer changed; the picture is the same in both "
                "files. The page has text of its own, so it is not read again, the words are "
                "not doubled, and the change carries no \"Read from a scan\" marker "
                "(plan decision 10)."])


# --------------------------------------------------------------------------
# Image files
# --------------------------------------------------------------------------

BG = (244, 241, 234)
SIZE = (800, 600)


def star(cx, cy, r_out, r_in, n=5):
    import math
    pts = []
    for i in range(2 * n):
        r = r_out if i % 2 == 0 else r_in
        a = -math.pi / 2 + i * math.pi / n
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def bbox(pts):
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return (min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys))


SCENE = {
    "circle": {"box": (70, 60, 120, 120), "fill": (210, 50, 50)},
    "rect": {"box": (560, 70, 160, 110), "fill": (30, 111, 217)},
    "triangle": {"pts": [(340, 240), (460, 240), (400, 350)], "fill": (46, 158, 91)},
    "star": {"pts": star(150, 475, 62, 26), "fill": (230, 180, 20)},
    "purple": {"box": (560, 420, 160, 110), "fill": (155, 63, 181)},
}


def shape_box(name):
    s = SCENE[name]
    return s["box"] if "box" in s else bbox(s["pts"])


def scene(overrides=None, remove=()):
    overrides = overrides or {}
    img = Image.new("RGB", SIZE, BG)
    d = ImageDraw.Draw(img)
    for name, s in SCENE.items():
        if name in remove:
            continue
        fill = overrides.get(name, s["fill"])
        if name == "circle":
            x, y, w, h = s["box"]
            d.ellipse([x, y, x + w - 1, y + h - 1], fill=fill)
        elif "box" in s:
            x, y, w, h = s["box"]
            d.rectangle([x, y, x + w - 1, y + h - 1], fill=fill)
        else:
            d.polygon(s["pts"], fill=fill)
    return img


def content_layer(circle_fill=(30, 111, 217)):
    """Shapes for the transform pairs, inside a plain margin so moves stay on canvas."""
    layer = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse([230, 180, 329, 279], fill=circle_fill)
    d.rectangle([380, 180, 539, 279], fill=(210, 50, 50))
    d.polygon([(260, 330), (360, 330), (310, 420)], fill=(46, 158, 91))
    d.text((395, 345), "DIFF", font=ImageFont.truetype(FONT_DEJAVU_BOLD, 52), fill=(40, 40, 40))
    return layer


def on_bg(layer):
    img = Image.new("RGB", SIZE, BG)
    img.paste(layer, (0, 0), layer)
    return img


def shifted(layer, dx, dy):
    # Copied exactly, colour and transparency, with no mask: pasting the layer
    # with itself as the mask would multiply its transparency by itself.
    out = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    out.paste(layer, (dx, dy))
    return out


def scaled(layer, factor):
    cx, cy = SIZE[0] / 2, SIZE[1] / 2
    inv = 1 / factor
    return layer.transform(SIZE, Image.AFFINE,
                           (inv, 0, cx - cx * inv, 0, inv, cy - cy * inv), resample=Image.BICUBIC)


def splice_exif(jpeg, tags):
    """Return the same compressed JPEG with an EXIF APP1 segment in place of APP0."""
    assert jpeg[:2] == b"\xff\xd8"
    i = 2
    if jpeg[2:4] == b"\xff\xe0":
        i = 4 + int.from_bytes(jpeg[4:6], "big")
    ex = Image.Exif()
    for k, v in tags.items():
        ex[k] = v
    payload = ex.tobytes()
    if not payload.startswith(b"Exif\x00\x00"):
        payload = b"Exif\x00\x00" + payload
    return b"\xff\xd8\xff\xe1" + (len(payload) + 2).to_bytes(2, "big") + payload + jpeg[i:]


MAKE, MODEL, ORIENTATION, DATETIME = 0x010F, 0x0110, 0x0112, 0x0132


def gen_images():
    cat = "Images"
    base = scene()

    box = shape_box("rect")
    emit("img-01-one-area-edited", cat, "One area edited", "Areas", "find-it",
         ("old.png", png_bytes(base)), ("new.png", png_bytes(scene({"rect": (240, 140, 30)}))),
         {"changes": [area("Area changed", 1, box, SIZE)]},
         notes=["The blue rectangle turns orange."])

    edits = {"circle": (20, 160, 160), "triangle": (230, 90, 160), "purple": (120, 120, 120)}
    order = sorted(edits, key=lambda n: (shape_box(n)[1], shape_box(n)[0]))
    emit("img-02-several-areas-edited", cat, "Several areas edited", "Numbering", "find-it",
         ("old.png", png_bytes(base)), ("new.png", png_bytes(scene(edits))),
         {"ordered": True,
          "changes": [area("Area changed", i, shape_box(n), SIZE, shape=n)
                      for i, n in enumerate(order, 1)]},
         notes=["Three shapes change colour. Areas are numbered top to bottom (SPEC 3.8)."])

    emit("img-03-object-removed", cat, "Object removed", "Area removal", "find-it",
         ("old.png", png_bytes(base)), ("new.png", png_bytes(scene(remove=("star",)))),
         {"changes": [area("Area removed", 1, shape_box("star"), SIZE)]},
         notes=["The yellow star is gone; its region is now plain background."])

    old_jpg = jpeg_bytes(base, 92)
    new_jpg = jpeg_bytes(Image.open(io.BytesIO(old_jpg)), 85)
    emit("img-04-resaved-jpg", cat, "Re-saved JPG, same picture", "Leave it alone",
         "leave-alone", ("old.jpg", old_jpg), ("new.jpg", new_jpg), {},
         notes=["new.jpg is old.jpg decoded and saved again at quality 85 (old was 92). "
                "Only compression noise differs. Scored at the default sensitivity."])

    layer = content_layer()
    plain = on_bg(layer)
    whole = "Whole file"  # SPEC section 5
    emit("img-05-shifted", cat, "Shifted by a known amount", "Shift", "find-it",
         ("old.png", png_bytes(plain)), ("new.png", png_bytes(on_bg(shifted(layer, 40, 25)))),
         {"changes": [change("Image shifted", "Image", whole, dx=40, dy=25,
                             direction="right and down")]},
         notes=["All content moves 40 px right and 25 px down on a plain background. "
                "dx and dy are in pixels; positive means right and down."])

    emit("img-06-scaled", cat, "Scaled by a known amount", "Scale", "find-it",
         ("old.png", png_bytes(plain)), ("new.png", png_bytes(on_bg(scaled(layer, 1.25)))),
         {"changes": [change("Image scaled", "Image", whole, percent=125)]},
         notes=["All content is scaled to 125% around the centre. Canvas size is unchanged."])

    rot = layer.rotate(-15, resample=Image.BICUBIC, center=(400, 300))
    emit("img-07-rotated", cat, "Rotated by a known angle", "Rotation", "find-it",
         ("old.png", png_bytes(plain)), ("new.png", png_bytes(on_bg(rot))),
         {"changes": [change("Image rotated", "Image", whole, degrees=15, direction="clockwise")]},
         notes=["All content is turned 15 degrees clockwise around the centre. "
                "Canvas size is unchanged."])

    edited = shifted(content_layer(circle_fill=(230, 120, 20)), -30, 20)
    circle_new = (230 - 30, 180 + 20, 100, 100)
    emit("img-08-shifted-with-edit", cat, "Shifted, with one real edit", "Alignment", "find-it",
         ("old.png", png_bytes(plain)), ("new.png", png_bytes(on_bg(edited))),
         {"changes": [change("Image shifted", "Image", whole, dx=-30, dy=20,
                             direction="left and down"),
                      area("Area changed", 1, circle_new, SIZE)]},
         notes=["All content moves 30 px left and 20 px down, and the blue circle turns orange. "
                "The area box is given in new-image coordinates."])

    buf = io.BytesIO()
    base.save(buf, "WEBP", lossless=True, exact=True)
    webp = buf.getvalue()
    assert ImageChops.difference(Image.open(io.BytesIO(webp)).convert("RGB"), base).getbbox() is None
    emit("img-09-png-vs-webp", cat, "PNG against WEBP, same picture", "Cross-format", "find-it",
         ("old.png", png_bytes(base)), ("new.webp", webp),
         {"changes": [change("Format changed", "Metadata", whole, oldValue="PNG", newValue="WEBP")]},
         notes=["new.webp is lossless; every pixel matches old.png."])

    photo = scene()
    common = {MAKE: "DiffDoc", MODEL: "Test Camera A", DATETIME: "2026:01:01 12:00:00"}
    upright = splice_exif(jpeg_bytes(photo, 92), {**common, ORIENTATION: 1})
    sideways = splice_exif(jpeg_bytes(photo.transpose(Image.ROTATE_90), 92), {**common, ORIENTATION: 6})
    shown = ImageOps.exif_transpose(Image.open(io.BytesIO(sideways))).convert("RGB")
    assert shown.size == SIZE
    emit("img-10-orientation", cat, "Photo with orientation data", "Orientation", "leave-alone",
         ("old.jpg", upright), ("new.jpg", sideways), {},
         notes=["old.jpg is stored upright (800 x 600, Orientation 1). new.jpg stores the same "
                "picture turned on its side (600 x 800) with EXIF Orientation 6, so it displays "
                "upright. After IMG-2 both are the same picture."])

    small = base.resize((400, 300), Image.LANCZOS)
    emit("img-11-different-size", cat, "Different size", "Dimensions", "find-it",
         ("old.png", png_bytes(base)), ("new.png", png_bytes(small)),
         {"changes": [change("Dimensions changed", "Metadata", whole,
                             oldValue="800 × 600", newValue="400 × 300")]},
         notes=["The same picture saved at half the width and height."])

    body = jpeg_bytes(photo, 92)
    emit("img-12-camera-data-edited", cat, "Camera data edited", "Metadata", "find-it",
         ("old.jpg", splice_exif(body, common)),
         ("new.jpg", splice_exif(body, {**common, MODEL: "Test Camera B"})),
         {"changes": [change("Metadata changed", "Metadata", whole, property="Model",
                             oldValue="Test Camera A", newValue="Test Camera B")]},
         notes=["The compressed picture data is byte-for-byte identical. Only the EXIF "
                "camera model differs."])


# --------------------------------------------------------------------------
# SVG
# --------------------------------------------------------------------------

SVG_SIZE = (400, 300)


def svg(badge="#1e6fd9", dot=(300, 80), caption="Version 1", extra="", dot_last=False,
        root_extra="", tail="", dot_fill="#e0a100"):
    dot_el = f'    <circle id="dot" cx="{dot[0]}" cy="{dot[1]}" r="40" fill="{dot_fill}"/>\n'
    paths = ('    <path d="M 40 200 L 120 260 L 40 260 Z" fill="#2e9e5b"/>\n'
             '    <path d="M 160 200 L 240 260 L 160 260 Z" fill="#9b3fb5"/>\n')
    group = (paths + dot_el) if dot_last else (dot_el + paths)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"{root_extra}>\n'
            '  <rect id="background" x="0" y="0" width="400" height="300" fill="#ffffff"/>\n'
            '  <g id="logo">\n'
            f'    <rect id="badge" x="40" y="40" width="120" height="80" fill="{badge}"/>\n'
            + group + extra +
            '  </g>\n'
            f'  <text id="caption" x="260" y="250" font-family="sans-serif" font-size="24" fill="#222222">{caption}</text>\n'
            + tail + '</svg>\n').encode()


def gen_svg():
    cat = "SVG"
    base = svg()

    emit("svg-01-colour-changed", cat, "Colour changed", "Attributes", "find-it",
         ("old.svg", base), ("new.svg", svg(badge="#d93a1e")),
         {"changes": [
             change("Element changed", "SVG element", "g#logo › rect#badge",
                    attribute="fill", oldValue="#1e6fd9", newValue="#d93a1e")],
          "pictureAreas": [area("Area changed", 1, (40, 40, 120, 80), SVG_SIZE)]},
         notes=["The picture comparison is a view onto the source edit: it draws the area box "
                "but never adds to the summary (SPEC 3.9)."])

    ellipse = '    <ellipse cx="300" cy="190" rx="40" ry="20" fill="#444444"/>\n'
    emit("svg-02-shape-added", cat, "Shape added", "Elements", "find-it",
         ("old.svg", base), ("new.svg", svg(extra=ellipse)),
         {"changes": [
             change("Element added", "SVG element", "g#logo › ellipse",
                    newValue=ellipse.strip())],
          "pictureAreas": [area("Area added", 1, (260, 170, 80, 40), SVG_SIZE)]},
         notes=["The picture comparison is a view onto the source edit: it draws the area box "
                "but never adds to the summary (SPEC 3.9)."])

    reordered = (
        '<svg viewBox="0 0 400 300" height="300" width="400" xmlns="http://www.w3.org/2000/svg">\n'
        '<rect fill="#ffffff" height="300" width="400" y="0" x="0" id="background"/>\n'
        '<g id="logo">\n'
        '<rect fill="#1e6fd9" height="80" width="120" y="40" x="40" id="badge"/>\n'
        '<path fill="#2e9e5b" d="M 40 200 L 120 260 L 40 260 Z"/>\n'
        '<path fill="#9b3fb5" d="M 160 200 L 240 260 L 160 260 Z"/>\n'
        '<circle fill="#e0a100" r="40" cy="80" cx="300" id="dot"/>\n'
        '</g>\n'
        '<text fill="#222222" font-size="24" font-family="sans-serif" y="250" x="260" id="caption">Version 1</text>\n'
        '</svg>\n').encode()
    emit("svg-03-source-reordered", cat, "Source reordered, looks identical", "Both answers",
         "find-it", ("old.svg", base), ("new.svg", reordered),
         {"changes": [change("Element moved", "SVG element", "g#logo › circle#dot",
                             oldValue="child 2 of g#logo", newValue="child 4 of g#logo")],
          "pictureAreas": []},
         notes=["Attribute order and indentation change everywhere; those are not changes. "
                "circle#dot moves from second to last child of g#logo. It overlaps nothing, "
                "so the picture is identical.",
                "Source answer: one Element moved, the only counted change. Picture view: "
                "no areas, so it says the two look identical (SPEC 3.9)."])

    emit("svg-04-text-edited", cat, "Text edited", "SVG text", "find-it",
         ("old.svg", base), ("new.svg", svg(caption="Version 2")),
         {"changes": [
             change("Text changed", "Text", "text#caption", oldValue="Version 1",
                    newValue="Version 2", wordsRemoved=["1"], wordsAdded=["2"])],
          "pictureAreas": [area("Area changed", 1, (260, 228, 110, 28), SVG_SIZE)]},
         notes=["The picture comparison is a view onto the source edit: it draws the area box "
                "but never adds to the summary (SPEC 3.9).",
                "The area box covers the whole caption; a reported box that overlaps it matches."])

    emit("svg-05-shape-moved", cat, "Shape moved", "Position", "find-it",
         ("old.svg", base), ("new.svg", svg(dot=(300, 160))),
         {"changes": [change("Element moved", "SVG element", "g#logo › circle#dot",
                             oldValue="cx=300 cy=80", newValue="cx=300 cy=160")],
          "unscored": ["pictureAreas"]},
         notes=["circle#dot moves 80 px down the canvas. Its place in the file is unchanged."],
         decisions=["OQ-14"])

    # The same drawing written another way (Stage 6 Part J, SPEC decision 152).
    reformatted = (
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 300' width='400' height='300'>\n"
        "<rect id='background' y='0' x='0' height='300' width='400' fill='#ffffff'/>\n"
        "<g id='logo'>\n"
        "  <rect id='badge' y='40' x='40' height='80' width='120' fill='#1e6fd9'/>\n"
        "  <circle id='dot' cy='80' cx='300' r='40' fill='#e0a100'/>\n"
        "  <path fill='#2e9e5b' d='M 40 200 L 120 260 L 40 260 Z'/>\n"
        "  <path fill='#9b3fb5' d='M 160 200 L 240 260 L 160 260 Z'/>\n"
        "</g>\n"
        "<text id='caption' y='250' x='260' font-size='24' font-family='sans-serif' "
        "fill='#222222'>Version 1</text>\n"
        "</svg>\n").encode()
    emit("svg-06-reformatted", cat, "Reformatted, same drawing", "Written differently",
         "leave-alone", ("old.svg", base), ("new.svg", reformatted),
         {"changes": [], "pictureAreas": []},
         notes=["The same drawing written another way: the attributes in another order, "
                "single quotes, another indentation. Nothing changed inside the file, and "
                "the picture says the same (SPEC 3.9)."],
         decisions=["Stage 6 decision 152"])

    # A style property against the attribute it replaces (SPEC decision 138).
    styled = svg(badge="red").replace(b'fill="red"', b'style="fill:red"')
    emit("svg-07-style-vs-attribute", cat, "Style against attribute", "Styles",
         "leave-alone", ("old.svg", svg(badge="red")), ("new.svg", styled),
         {"changes": [], "pictureAreas": []},
         notes=["rect#badge draws itself with fill=\"red\" in the old file and with "
                "style=\"fill:red\" in the new one. A style property equal to the attribute "
                "it replaces is not a change (decision 138)."],
         decisions=["Stage 6 decision 138"])

    # An element that moves and changes at the same time (SPEC decision 152 (c)).
    emit("svg-08-moved-and-changed", cat, "Element moved and changed", "Position and attributes",
         "find-it", ("old.svg", base), ("new.svg", svg(dot=(300, 160), dot_fill="#d93a1e")),
         {"changes": [
             change("Element moved", "SVG element", "g#logo › circle#dot",
                    oldValue="cx=300 cy=80", newValue="cx=300 cy=160"),
             change("Element changed", "SVG element", "g#logo › circle#dot",
                    attribute="fill", oldValue="#e0a100", newValue="#d93a1e")],
          "unscored": ["pictureAreas"]},
         notes=["circle#dot moves 80 px down the canvas and changes its fill in the same edit. "
                "The two cards share a group, so the change list shows one line with a count "
                "(SPEC section 4, decision 152 (c)). The summary still counts both cards."],
         decisions=["OQ-14"])


def gen_svg_safety():
    """The SVG safety pairs (Stage 6 Part I, docs/STAGE6_PLAN.md section 5)."""
    cat = "Difficult and unsafe files"
    base = svg().decode()

    # A picture and a use that point at a file outside this one.
    outside = ('  <image href="https://example.com/photo.png" x="0" y="0" width="40" height="40"/>\n'
               '  <use href="other.svg#badge"/>\n')
    emit("unsafe-10-svg-external-reference", cat, "SVG with an outside reference",
         "Safety", "safety",
         ("old.svg", svg()), ("new.svg", svg(tail=outside)),
         {"outcome": "compare", "changes": [],
          "mustStrip": ["image href outside the file", "use href outside the file"],
          "mustRender": True},
         notes=["new.svg points at a picture and at a shape in another file, on another site. "
                "SVG-1 strips both references before anything else happens to the file, so "
                "nothing is fetched and the picture is drawn without them.",
                "Scored in Stage 6 Part K, where the picture is drawn and the browser check "
                "proves that no request leaves the page."])

    # A DOCTYPE with nested entities: the billion laughs bomb.
    bomb = ('<!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa">'
            '<!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">'
            '<!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">'
            '<!ENTITY d "&c;&c;&c;&c;&c;&c;&c;&c;&c;&c;">]>'
            + base.replace('Version 1', '&d;'))
    emit("unsafe-11-svg-entity-bomb", cat, "SVG with an entity bomb", "Safety", "safety",
         ("old.svg", svg()), ("new.svg", bomb.encode()),
         {"outcome": "refuse", "file": "new", "message": MSG_UNSAFE},
         notes=["new.svg opens with a DOCTYPE that defines four entities, each one ten times "
                "the one before, so the text would hold a billion characters. A DOCTYPE is "
                "refused as unsafe before anything is expanded (SPEC Stage 4 decision 48, "
                "Stage 6 decision 137), so the file never takes the page with it."])

    # A canvas far bigger than any screen.
    huge = base.replace('width="400" height="300"', 'width="100000" height="100000"')
    emit("unsafe-12-svg-huge-canvas", cat, "SVG with a huge canvas", "Safety", "safety",
         ("old.svg", svg()), ("new.svg", huge.encode()),
         {"outcome": "compare",
          "changes": [
              change("Element changed", "SVG element", "svg",
                     attribute="width, height", oldValue="400", newValue="100000"),
              change("Element changed", "SVG element", "rect#background",
                     attribute="width, height", oldValue="400", newValue="100000"),
          ],
          "pictureAreas": [],
          "mustRender": True},
         notes=["new.svg says its canvas is 100000 by 100000 pixels. That is a change in the "
                "file: the root's size and the background rectangle's size (SPEC Stage 6 "
                "decision 152 (h)), so the source comparison reports two Element changed "
                "cards.",
                "The picture is drawn at the size decision 8 sets, both sides at the old "
                "file's canvas (512 by 384 pixels), so the file cannot ask for a canvas no "
                "machine could hold and the two drawings are the same picture.",
                "Scored in Stage 6 Part K, where the picture is drawn (decision 153)."])

    # HTML inside the file, with a link that runs code.
    html = ('  <foreignObject width="120" height="40">\n'
            '    <body xmlns="http://www.w3.org/1999/xhtml">'
            '<a href="javascript:alert(1)">click me</a></body>\n'
            '  </foreignObject>\n')
    emit("unsafe-13-svg-foreign-object", cat, "SVG with HTML inside", "Safety", "safety",
         ("old.svg", svg()), ("new.svg", svg(tail=html)),
         {"outcome": "compare", "changes": [],
          "mustStrip": ["foreignObject element", "javascript: link"], "mustRender": True},
         notes=["new.svg holds a foreignObject with HTML and a javascript: link in it. "
                "SVG-1 strips the foreignObject before anything else happens to the file, so "
                "the HTML and the link are gone and the two files are the same."])


# --------------------------------------------------------------------------
# Difficult and unsafe files
# --------------------------------------------------------------------------

def encrypted_word_container(seed):
    """An encrypted Word file as Word stores it: not a zip but a Compound File
    (OLE2) container holding an EncryptionInfo stream and an EncryptedPackage
    stream (MS-OFFCRYPTO). Built by hand because no encryption tool is
    available to the generator: the container, directory and stream names are
    real, the EncryptionInfo is a well-formed agile descriptor, and the
    EncryptedPackage holds seeded random bytes in place of real ciphertext.
    Only 512-byte sectors are used; both streams are 4096 bytes or more, so no
    mini stream is needed."""
    rng = random.Random(seed)
    b64 = lambda n: base64.b64encode(rng.randbytes(n)).decode()
    descriptor = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n'
        '<encryption xmlns="http://schemas.microsoft.com/office/2006/encryption" '
        'xmlns:p="http://schemas.microsoft.com/office/2006/keyEncryptor/password">'
        f'<keyData saltSize="16" blockSize="16" keyBits="256" hashSize="64" cipherAlgorithm="AES" '
        f'cipherChaining="ChainingModeCBC" hashAlgorithm="SHA512" saltValue="{b64(16)}"/>'
        f'<dataIntegrity encryptedHmacKey="{b64(64)}" encryptedHmacValue="{b64(64)}"/>'
        '<keyEncryptors><keyEncryptor uri="http://schemas.microsoft.com/office/2006/keyEncryptor/password">'
        f'<p:encryptedKey spinCount="100000" saltSize="16" blockSize="16" keyBits="256" hashSize="64" '
        f'cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="SHA512" '
        f'saltValue="{b64(16)}" encryptedVerifierHashInput="{b64(16)}" '
        f'encryptedVerifierHashValue="{b64(64)}" encryptedKeyValue="{b64(32)}"/>'
        '</keyEncryptor></keyEncryptors></encryption>')
    info = struct.pack("<HHI", 4, 4, 0x40) + descriptor.encode()
    info += b" " * max(0, 4096 - len(info))
    package = struct.pack("<Q", 8192) + rng.randbytes(8192)

    sector = 512
    end, free, fatsect = 0xFFFFFFFE, 0xFFFFFFFF, 0xFFFFFFFD
    streams = [("EncryptionInfo", info), ("EncryptedPackage", package)]
    fat = [fatsect, end]  # sector 0: the FAT, sector 1: the directory
    starts = []
    for _, data in streams:
        count = -(-len(data) // sector)
        start = len(fat)
        starts.append(start)
        fat += [start + k + 1 for k in range(count - 1)] + [end]
    assert len(fat) <= sector // 4
    fat += [free] * (sector // 4 - len(fat))

    def entry(name, kind, left, right, child, start, size):
        n = (name + "\0").encode("utf-16-le") if name else b""
        return (n.ljust(64, b"\0") + struct.pack("<HBB", len(n), kind, 1)
                + struct.pack("<III", left, right, child) + b"\0" * 16 + struct.pack("<I", 0)
                + b"\0" * 16 + struct.pack("<IQ", start, size))
    none = 0xFFFFFFFF
    directory = (entry("Root Entry", 5, none, none, 1, end, 0)
                 + entry("EncryptionInfo", 2, none, 2, none, starts[0], len(info))
                 + entry("EncryptedPackage", 2, none, none, none, starts[1], len(package))
                 + entry("", 0, none, none, none, 0, 0))
    header = (bytes.fromhex("D0CF11E0A1B11AE1") + b"\0" * 16
              + struct.pack("<HHHHH", 0x3E, 3, 0xFFFE, 9, 6) + b"\0" * 6
              + struct.pack("<IIIIIIIII", 0, 1, 1, 0, 4096, end, 0, end, 0)
              + struct.pack("<I", 0) + struct.pack("<I", free) * 108)
    assert len(header) == sector
    body = b"".join(data.ljust(-(-len(data) // sector) * sector, b"\0") for _, data in streams)
    return header + struct.pack(f"<{sector // 4}I", *fat) + directory + body


def gen_unsafe():
    cat = "Difficult and unsafe files"
    good_pages, _ = flow([("h", "Harbour bridge inspection"), ("p", REPORT[0]), ("p", REPORT[1])])
    good = build_pdf(good_pages)

    rng = random.Random(42)
    damaged = good[:200] + rng.randbytes(4096)
    emit("unsafe-01-damaged-pdf", cat, "Damaged PDF", "Safety", "safety",
         ("old.pdf", good), ("new.pdf", damaged),
         {"outcome": "refuse", "file": "new", "message": MSG_DAMAGED},
         notes=["new.pdf keeps the first 200 bytes of a valid PDF (header included), then "
                "4 KB of random bytes. No catalog, no xref, no pages.",
                "Must show the message and must not crash the page (PRV-7)."])

    emit("unsafe-02-wrong-extension", cat, "File renamed to the wrong extension",
         "Type checking", "safety",
         ("old.pdf", good), ("new.pdf", png_bytes(scene())),
         {"outcome": "refuse", "file": "new", "detectedType": "PNG", "message": MSG_CANT_PAIR},
         notes=["new.pdf is really a PNG. IN-3 must detect PNG from the bytes. A PDF and a PNG "
                "cannot be paired (locked decision 6), so the pairing message appears."],
         decisions=["OQ-15"])

    minutes = [w_para("Meeting minutes", style="Heading1"),
               w_para("The board met on the third of February to agree the budget.")]
    bomb = build_docx(minutes, "Meeting minutes", huge_document_bytes=1 << 30)
    emit("unsafe-03-docx-zip-bomb", cat, "Word file that unpacks to something enormous",
         "Safety", "safety",
         ("old.docx", build_docx(minutes, "Meeting minutes")), ("new.docx", bomb),
         {"outcome": "refuse", "file": "new", "message": MSG_UNSAFE},
         notes=[f"new.docx is {len(bomb):,} bytes but word/document.xml unpacks to over 1 GiB "
                "(a giant XML comment). It must be refused before unpacking it all, without "
                "crashing or freezing the page."])

    script = ("  <script>alert('DiffDoc answer key: this script must never run')</script>\n")
    emit("unsafe-04-svg-with-script", cat, "SVG with a script inside", "Safety", "safety",
         ("old.svg", svg()),
         ("new.svg", svg(root_extra=' onload="alert(\'onload must never run\')"', tail=script)),
         {"outcome": "compare", "changes": [],
          "mustStrip": ["script element", "onload attribute on svg"], "mustRender": True},
         notes=["new.svg is old.svg plus a <script> element and an onload handler. Both are "
                "harmless alerts. SVG-1 strips them before anything else, so after cleaning "
                "the two files are the same and no change is reported. The picture is still drawn."])

    # Over every limit: > 50 MB and > 300 pages (412, as in SPEC section 8).
    # Too big to keep in the repo. scripts/build-oversized-pdf.mjs builds it
    # on demand, and npm run eval runs that first.
    emit("unsafe-05-over-every-limit", cat, "File over every limit", "Limits", "safety",
         ("old.pdf", good), ("new.pdf", None),
         {"outcome": "refuse", "file": "new",
          "message": "This file is 53 MB. DiffDoc compares files up to 50 MB."},
         notes=["new.pdf is not stored. It is built on demand by "
                f"{OVERSIZED_BUILDER}: 53,411,808 bytes (53 MB, where MB is 1,000,000 "
                "bytes, SPEC 7) and 412 pages, so it breaks the 50 MB file limit and the "
                "300-page limit (and the phone warning thresholds).",
                "The size check runs first and needs no parsing, so the size message is expected, "
                "before any comparison starts (IN-5)."])


def gen_unsafe_extra():
    """Pairs added after Stage 1, at the request of the user (Stage 4)."""
    cat = "Difficult and unsafe files"
    minutes = [w_para("Meeting minutes", style="Heading1"),
               w_para("The board met on the third of February to agree the budget.")]
    emit("unsafe-06-docx-password", cat, "Password-protected Word file", "Safety", "safety",
         ("old.docx", build_docx(minutes, "Meeting minutes")), ("new.docx", encrypted_word_container(6)),
         {"outcome": "refuse", "file": "new", "message": MSG_WORD_PASSWORD},
         notes=["new.docx is not a zip: it is the Compound File container Word writes for a "
                "password-protected file, with an EncryptedPackage stream. It must be refused "
                "with the password message, and no password is ever tried.",
                "Built by hand by the generator (no encryption tool was available): real container "
                "and stream names, seeded random bytes in place of real ciphertext."],
         decisions=["Stage 4 decision 47"])

    # 301 pages: one short paragraph per page, 300 hard page breaks between them.
    # app.xml claims 5, so only counting the breaks finds the real number.
    pages = []
    for k in range(301):
        if k:
            pages.append(PAGE_BREAK)
        pages.append(w_para(f"Page {k + 1} of the long report."))
    emit("unsafe-07-docx-pages", cat, "Word file over the page limit", "Limits", "safety",
         ("old.docx", build_docx(minutes, "Meeting minutes")),
         ("new.docx", build_docx(pages, "Long report", app_pages=5)),
         {"outcome": "refuse", "file": "new",
          "message": "This Word file has 301 pages. DiffDoc compares up to 300 pages."},
         notes=["new.docx has 301 pages: 300 hard page breaks between 301 one-line pages. Its "
                "docProps/app.xml claims 5 pages. The limit uses the larger of the claim and the "
                "counted pages (Stage 4 decisions 38 and 50), so it is refused with 301."],
         decisions=["Stage 4 decisions 38, 50"])


REAL = Path(__file__).resolve().parent / "real"


def gen_real():
    """Real-world-style files made by other programs, kept as they came (Stage 4 Part E)."""
    cat = "PDF"
    src = REAL / "pdf-real-01"
    old, new = (src / "old.pdf").read_bytes(), (src / "new.pdf").read_bytes()
    checklist = ("Record the issue and any error message.",
                 "Record the issue, the exact error message, and the affected feature.")
    evidence = ("Relevant timestamps, logs, and environment details.",
                "Relevant timestamps, logs, environment details, and the app version.")
    note = "Keep customer updates brief. If a target is at risk, {} the customer before the target is missed."
    emit("pdf-real-01", cat, "Real PDF: headings, bullets and a table", "Paragraphs", "find-it",
         ("old.pdf", old), ("new.pdf", new),
         {"changes": [
             change("Text changed", "Text", "Page 1", oldValue="Version: OLD", newValue="Version: NEW",
                    wordsRemoved=["OLD"], wordsAdded=["NEW"]),
             change("Text changed", "Text", "Page 1", oldValue=checklist[0], newValue=checklist[1],
                    wordsRemoved=["and", "any"],
                    wordsAdded=[",", "the", "exact", ",", "and", "the", "affected", "feature"]),
             change("Text changed", "Text", "Page 1", oldValue=evidence[0], newValue=evidence[1],
                    wordsRemoved=["and"], wordsAdded=[",", "and", "the", "app", "version"]),
             # Decision 80: the table is read as plain text, column by column, so the
             # header cell above joins the Follow-up row's value cell.
             change("Text changed", "Text", "Page 2", oldValue="Required value Action and due date, if any",
                    newValue="Required value Action, owner, and due date, if any",
                    wordsRemoved=[], wordsAdded=[",", "owner", ","]),
             change("Text changed", "Text", "Page 2", oldValue=note.format("tell"),
                    newValue=note.format("notify"), wordsRemoved=["tell"], wordsAdded=["notify"])]},
         notes=["Made with ReportLab by someone else, not by this generator; the files are copied "
                "from tools/answer-key/real/pdf-real-01/ unchanged.",
                "Body text is 10.5 pt with a 14 pt line step; headings are 16 pt and 12 pt bold; the "
                "title is 20 pt and the version line 8.5 pt; table text is 9 pt. Bullets are the "
                "ZapfDingbats glyph \"l\" (12 pt), drawn first on each bullet line. A repeated footer "
                "carries the page number. The table splits across the page break and repeats its "
                "header row on page 2.",
                "Every heading, the title, the version line and each bullet item is a paragraph of "
                "its own. Bullet values carry no bullet glyph (as decisions 29 and 43 for Markdown "
                "and Word).",
                "The Investigation paragraph is set in 11.5 pt in new.pdf and 10.5 pt in old.pdf, "
                "with the same words: no change (decision 74).",
                "The answer key that came with the files (DiffDoc_real_pdf_v2_answer_key.pdf, not "
                "kept) reads: Expected changes. 1. Text changed. Location: 1. Intake and triage, "
                "intake checklist, second bullet. Old: \"Record the issue and any error message.\" "
                "New: \"Record the issue, the exact error message, and the affected feature.\" "
                "2. Text changed. Location: 2.1 Evidence to collect, third bullet. Old: \"Relevant "
                "timestamps, logs, and environment details.\" New: \"Relevant timestamps, logs, "
                "environment details, and the app version.\" 3. Text changed. Location: Closure "
                "record table, Follow-up row, Required value cell. Old: \"Action and due date, if "
                "any\" New: \"Action, owner, and due date, if any\" 4. Text changed. Location: "
                "Operational note paragraph. Old: \"tell the customer\" New: \"notify the customer\". "
                "Formatting / structure checks: the Investigation paragraph in the NEW PDF uses a "
                "slightly larger font size than in OLD, but its wording is identical. This should "
                "not be reported as a text change. If DiffDoc supports formatting-change detection "
                "for PDF text, it may report one formatting change, separately from text changes. "
                "Both files include numbered headings (1, 1.1, 2, 2.1, 3), bullet lists, a table, "
                "and repeated footer text with page numbers. The exact page breaks can depend on the "
                "PDF renderer; do not treat page number or text reflow alone as content changes. "
                "Expected unchanged areas: Purpose paragraph; all headings; the first and third "
                "intake bullets; response targets; investigation paragraph wording; the first two "
                "evidence bullets; resolution/handoff paragraph; first three table rows except the "
                "Follow-up value; and the Reference paragraph. Interpretation notes: the four text "
                "edits above are deliberate. Do not report the same edit twice because it appears "
                "in both extracted text and a rendered page view. A formatting-only change, if "
                "detected, should be classified as Modified and should not be represented as "
                "Removed + Added. The page count itself is not a change. Generated as controlled "
                "synthetic PDFs using ReportLab for reproducible software testing.",
                "The \"Version: OLD\" to \"Version: NEW\" edit is not in that answer key; it is a real "
                "edit and is expected here (Stage 4 Part E)."],
         decisions=["Stage 4 decisions 74, 80"])

    src = REAL / "pdf-real-02"
    old, new = (src / "old.pdf").read_bytes(), (src / "new.pdf").read_bytes()
    investigation = "The owner reproduces the issue, checks recent changes, and records evidence before proposing a fix. If the issue cannot be reproduced, the owner asks for {} that would help."
    table = "Required value Resolved, workaround, or unresolved Named person responsible for the next step {}"
    emit("pdf-real-02", cat, "Real PDF: LibreOffice export of Word files", "Paragraphs", "find-it",
         ("old.pdf", old), ("new.pdf", new),
         {"changes": [
             change("Text changed", "Text", "Page 1", oldValue="Northstar Support Guide OLD",
                    newValue="Northstar Support Guide NEW", wordsRemoved=["OLD"], wordsAdded=["NEW"]),
             change("Text changed", "Text", "Page 1", oldValue="Document version: OLD",
                    newValue="Document version: NEW", wordsRemoved=["OLD"], wordsAdded=["NEW"]),
             change("Text changed", "Text", "Page 1", oldValue=checklist[0], newValue=checklist[1],
                    wordsRemoved=["and", "any"],
                    wordsAdded=[",", "the", "exact", ",", "and", "the", "affected", "feature"]),
             change("Paragraph added", "Text", "Page 1", newValue="Add the request to the daily triage log."),
             change("Text changed", "Text", "Page 1",
                    oldValue=investigation.format("the smallest additional detail"),
                    newValue=investigation.format("one additional detail"),
                    wordsRemoved=["the", "smallest"], wordsAdded=["one"]),
             change("Text changed", "Text", "Page 1", oldValue=evidence[0], newValue=evidence[1],
                    wordsRemoved=["and"], wordsAdded=[",", "and", "the", "app", "version"]),
             # Decision 80: as in pdf-real-01, the table is plain text, so the cell joins the
             # header cell and the cells above it.
             change("Text changed", "Text", "Page 1", oldValue=table.format("Action and due date, if any"),
                    newValue=table.format("Action, owner, and due date, if any"),
                    wordsRemoved=[], wordsAdded=[",", "owner", ","]),
             change("Text changed", "Text", "Page 1", oldValue=note.format("tell"),
                    newValue=note.format("notify"), wordsRemoved=["tell"], wordsAdded=["notify"])]},
         notes=["Made by LibreOffice Writer from DOCX files, not by this generator, Word or Google "
                "Docs; the files are copied from tools/answer-key/real/pdf-real-02/ unchanged.",
                "The maker's own key lists 6 changes and misses the title edit and the "
                "\"Document version: OLD\" to \"NEW\" edit. Both are real edits, so 8 changes are "
                "expected: 7 Text changed and 1 Paragraph added.",
                "Not changes: headings, response targets, the Resolution paragraph, the Outcome "
                "and Owner rows, the Reference paragraph, the footer line and page reflow.",
                "The Follow-up cell is expected as a Text changed card, not a table row "
                "(decision 80)."],
         decisions=["Stage 4 decisions 74, 80"])


def gen_images_extra():
    """Pairs added in Stage 5 Part B2 (docs/STAGE5_PLAN.md section 4.2)."""
    cat = "Images"
    base = scene()

    def png_at(dpi):
        buf = io.BytesIO()
        base.save(buf, "PNG", dpi=(dpi, dpi))
        return buf.getvalue()

    old_png, new_png = png_at(72), png_at(300)
    # Pillow writes pHYs as dots per metre: 72 DPI is 2835 and 300 DPI is 11811.
    assert [round(Image.open(io.BytesIO(b)).info["dpi"][0]) for b in (old_png, new_png)] == [72, 300]
    assert ImageChops.difference(Image.open(io.BytesIO(old_png)).convert("RGB"), Image.open(io.BytesIO(new_png)).convert("RGB")).getbbox() is None
    emit("img-14-resolution-changed", cat, "Resolution changed, same picture", "Resolution", "find-it",
         ("old.png", old_png), ("new.png", new_png),
         {"changes": [change("Resolution changed", "Metadata", "Whole file", oldValue="72 DPI", newValue="300 DPI")]},
         notes=["Every pixel is the same. Only the PNG pHYs chunk differs: 2835 dots per metre "
                "(72 DPI) against 11811 (300 DPI)."],
         decisions=["Stage 5 decision 93"])

    cat = "Difficult and unsafe files"
    # A 1-bit picture of 20000 x 20000 pixels (400 megapixels) packs into a few KB.
    # The header alone is enough to refuse it (Stage 5 decision 94), before a pixel is decoded.
    Image.MAX_IMAGE_PIXELS = None
    bomb = io.BytesIO()
    Image.new("1", (20000, 20000), 0).save(bomb, "PNG", compress_level=9)
    bomb = bomb.getvalue()
    assert len(bomb) < 1_000_000, len(bomb)
    emit("unsafe-08-pixel-bomb", cat, "Small PNG that claims a huge picture", "Safety", "safety",
         ("old.png", png_bytes(base)), ("new.png", bomb),
         {"outcome": "refuse", "file": "new", "message": msg_picture_too_large(20000, 20000)},
         notes=[f"new.png is {len(bomb):,} bytes but its header says 20000 x 20000 pixels (400 "
                "megapixels, over the 120 megapixel ceiling). It must be refused from the header "
                "without decoding a pixel, and without crashing or freezing the page (PRV-7)."],
         decisions=["Stage 5 decision 94"])

    whole = png_bytes(base)
    emit("unsafe-09-damaged-image", cat, "PNG with its image data cut off", "Safety", "safety",
         ("old.png", whole), ("new.png", whole[:len(whole) * 6 // 10]),
         {"outcome": "refuse", "file": "new", "message": MSG_DAMAGED},
         notes=["new.png is old.png cut off 60 percent of the way through its file, inside the "
                "image data. The header is good, so the size is known, but the picture is "
                "incomplete. It must be refused with the damaged message and must not crash "
                "the page (PRV-7)."])


MSG_ANIMATED = "Only the first frame of an animated image is compared."
MSG_REDUCED = ("This image is larger than 50 megapixels, so it was compared at reduced size. "
               "Very small changes may not show.")


def png_chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)


def png16_bytes(img):
    """A 16-bit RGB PNG (48 bits a pixel), written by hand: Pillow cannot write one.
    Each 8-bit value v becomes v * 257, which reads back as exactly v."""
    w, h = img.size
    px = img.convert("RGB").tobytes()
    rows = bytearray()
    for y in range(h):
        rows.append(0)
        for v in px[y * w * 3:(y + 1) * w * 3]:
            rows += struct.pack(">H", v * 257)
    return (b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 16, 2, 0, 0, 0))
            + png_chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + png_chunk(b"IEND", b""))


def mat_mul(a, b):
    return [[sum(a[r][k] * b[k][c] for k in range(3)) for c in range(len(b[0]))] for r in range(3)]


def mat_inv(m):
    (a, b, c), (d, e, f), (g, h, i) = m
    A, B, C = e * i - f * h, -(d * i - f * g), d * h - e * g
    det = a * A + b * B + c * C
    return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
            [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
            [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]]


def s15(v):
    return round(v * 65536) / 65536


def display_p3_to_xyz_d50():
    """Display P3 (P3 primaries, D65 white) to XYZ, adapted to D50 with Bradford, as an ICC profile stores it."""
    def xyz(x, y):
        return [x / y, 1.0, (1 - x - y) / y]
    prim = [xyz(0.680, 0.320), xyz(0.265, 0.690), xyz(0.150, 0.060)]
    m = [[prim[c][r] for c in range(3)] for r in range(3)]
    d65, d50 = xyz(0.3127, 0.3290), [0.96422, 1.0, 0.82521]
    s = mat_mul(mat_inv(m), [[v] for v in d65])
    m = [[m[r][c] * s[c][0] for c in range(3)] for r in range(3)]
    brad = [[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]]
    src, dst = mat_mul(brad, [[v] for v in d65]), mat_mul(brad, [[v] for v in d50])
    scale = [[dst[r][0] / src[r][0] if r == c else 0 for c in range(3)] for r in range(3)]
    adapt = mat_mul(mat_inv(brad), mat_mul(scale, brad))
    return [[s15(v) for v in row] for row in mat_mul(adapt, m)]


# sRGB's colorants adapted to D50, the same numbers packages/engine/src/readers/raster/icc.ts uses.
SRGB_TO_XYZ_D50 = [[0.4360747, 0.3850649, 0.1430804], [0.2225045, 0.7168786, 0.0606169],
                   [0.0139322, 0.0971045, 0.7141733]]


def srgb_to_linear(v):
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def linear_to_srgb(v):
    return 12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055


def display_p3_icc(matrix):
    """A small ICC v4 display profile: three XYZ colorants, the sRGB curve as a parametric
    curve (shared by the three channels), white point, description and copyright."""
    def mluc(text):
        body = text.encode("utf-16-be")
        return b"mluc" + bytes(4) + struct.pack(">II", 1, 12) + b"enUS" + struct.pack(">II", len(body), 28) + body

    def xyz(v):
        return b"XYZ " + bytes(4) + b"".join(struct.pack(">i", round(c * 65536)) for c in v)

    para = b"para" + bytes(4) + struct.pack(">HH", 3, 0) + b"".join(
        struct.pack(">i", round(v * 65536)) for v in (2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045))
    tags = [(b"desc", mluc("Display P3 (DiffDoc answer key)")), (b"cprt", mluc("No copyright, use freely")),
            (b"wtpt", xyz([0.9642, 1.0, 0.8249])),
            (b"rXYZ", xyz([matrix[r][0] for r in range(3)])), (b"gXYZ", xyz([matrix[r][1] for r in range(3)])),
            (b"bXYZ", xyz([matrix[r][2] for r in range(3)])), (b"rTRC", para)]
    table_end = 128 + 4 + 12 * (len(tags) + 2)
    entries, data, offsets = [], b"", {}
    for sig, body in tags:
        offsets[sig] = (table_end + len(data), len(body))
        data += body + bytes(-len(body) % 4)
    for sig, _ in tags:
        entries.append(sig + struct.pack(">II", *offsets[sig]))
    for sig in (b"gTRC", b"bTRC"):  # the three curves share one tag
        entries.append(sig + struct.pack(">II", *offsets[b"rTRC"]))
    size = table_end + len(data)
    header = (struct.pack(">I", size) + bytes(4) + struct.pack(">I", 0x04300000) + b"mntrRGB XYZ "
              + struct.pack(">6H", 2026, 1, 1, 0, 0, 0) + b"acsp" + bytes(4 * 4 + 8 + 4)
              + b"".join(struct.pack(">i", round(c * 65536)) for c in (0.9642, 1.0, 0.8249)) + bytes(4 + 16 + 28))
    assert len(header) == 128
    return header + struct.pack(">I", len(entries)) + b"".join(entries) + data


def gen_images_part_c():
    """Pairs added in Stage 5 Part C (docs/STAGE5_PLAN.md section 4.2, and img-25)."""
    cat = "Images"
    whole = "Whole file"
    base = scene()

    box = (300, 60, 140, 90)
    added = scene()
    x, y, w, h = box
    ImageDraw.Draw(added).rectangle([x, y, x + w - 1, y + h - 1], fill=(20, 140, 160))
    emit("img-13-area-added", cat, "Shape added on plain background", "Area added", "find-it",
         ("old.png", png_bytes(base)), ("new.png", png_bytes(added)),
         {"changes": [area("Area added", 1, box, SIZE)]},
         notes=["A teal rectangle appears where the background was plain."])

    def transparent_scene(hidden, overrides=None):
        img = Image.new("RGBA", SIZE, hidden + (0,))
        d = ImageDraw.Draw(img)
        for name, s in SCENE.items():
            fill = (overrides or {}).get(name, s["fill"]) + (255,)
            if name == "circle":
                x, y, w, h = s["box"]
                d.ellipse([x, y, x + w - 1, y + h - 1], fill=fill)
            elif "box" in s:
                x, y, w, h = s["box"]
                d.rectangle([x, y, x + w - 1, y + h - 1], fill=fill)
            else:
                d.polygon(s["pts"], fill=fill)
        return img

    old_t, new_t = transparent_scene((0, 0, 0)), transparent_scene((255, 0, 255), {"rect": (240, 140, 30)})
    assert old_t.getpixel((0, 0)) == (0, 0, 0, 0) and new_t.getpixel((0, 0)) == (255, 0, 255, 0)
    emit("img-15-transparent-png", cat, "Transparent PNG, one shape recoloured", "Transparency", "find-it",
         ("old.png", png_bytes(old_t)), ("new.png", png_bytes(new_t)),
         {"changes": [area("Area changed", 1, shape_box("rect"), SIZE)]},
         notes=["Both files have a fully transparent background. The colour stored under the "
                "transparent pixels is black in old.png and magenta in new.png, everywhere: "
                "fully transparent pixels compare equal whatever colour they hide. Only the "
                "blue rectangle, turned orange, is a change."],
         decisions=["Stage 5 decision 97"])

    emit("img-16-one-pixel", cat, "One-pixel picture, colour changed", "Smallest picture", "find-it",
         ("old.png", png_bytes(Image.new("RGB", (1, 1), (30, 111, 217)))),
         ("new.png", png_bytes(Image.new("RGB", (1, 1), (240, 140, 30)))),
         {"changes": [area("Area changed", 1, (0, 0, 1, 1), (1, 1))]},
         notes=["A 1 x 1 picture whose only pixel changes from blue to orange."])

    def animated(second):
        frames = [base, scene(second)]
        buf = io.BytesIO()
        frames[0].save(buf, "WEBP", save_all=True, append_images=frames[1:], lossless=True, exact=True,
                       duration=500, loop=0)
        return buf.getvalue()

    old_anim, new_anim = animated({"rect": (240, 140, 30)}), animated({"circle": (20, 160, 160)})
    for data in (old_anim, new_anim):
        anim = Image.open(io.BytesIO(data))
        assert anim.is_animated and anim.n_frames == 2
    assert old_anim != new_anim
    emit("img-17-animated-webp", cat, "Animated WebP, same first frame", "Animation", "leave-alone",
         ("old.webp", old_anim), ("new.webp", new_anim),
         {"notices": [MSG_ANIMATED]},
         notes=["Two-frame animated WebPs. The first frames are the same picture; the second "
                "frames differ (the rectangle turns orange in one, the circle teal in the other). "
                "Only the first frame is compared, so there are no changes, and the result shows "
                "the first-frame notice."],
         decisions=["Stage 5 decision 91"])

    def cmyk_jpeg(img):
        buf = io.BytesIO()
        img.convert("CMYK").save(buf, "JPEG", quality=92)
        return buf.getvalue()

    old_cmyk, new_cmyk = cmyk_jpeg(base), cmyk_jpeg(scene({"rect": (240, 140, 30)}))
    assert Image.open(io.BytesIO(old_cmyk)).mode == "CMYK"
    emit("img-18-cmyk-jpeg", cat, "CMYK JPEG, one shape recoloured", "CMYK", "find-it",
         ("old.jpg", old_cmyk), ("new.jpg", new_cmyk),
         {"changes": [area("Area changed", 1, shape_box("rect"), SIZE)]},
         notes=["Both files are CMYK JPEGs (quality 92) of the same scene; the blue rectangle "
                "turns orange in new.jpg. The browser converts CMYK to RGB, so the colours differ "
                "between browsers; both files are converted the same way."],
         decisions=["Stage 5 decision 97"])

    emit("img-19-16bit-png", cat, "16-bit PNG against the 8-bit PNG", "Bit depth", "leave-alone",
         ("old.png", png16_bytes(base)), ("new.png", png_bytes(base)), {},
         notes=["old.png stores 16 bits a channel (each value v as v x 257); new.png is the same "
                "picture at 8 bits. Rounded to 8 bits, every pixel is equal."],
         decisions=["Stage 5 decision 97"])

    gray = base.convert("L")
    emit("img-20-grayscale", cat, "Grayscale PNG against the same picture in RGB", "Grayscale",
         "leave-alone", ("old.png", png_bytes(gray)), ("new.png", png_bytes(gray.convert("RGB"))), {},
         notes=["old.png is a one-channel grayscale PNG; new.png is the same gray values stored "
                "as RGB."],
         decisions=["Stage 5 decision 97"])

    p3 = display_p3_to_xyz_d50()
    to_p3 = mat_mul(mat_inv(p3), SRGB_TO_XYZ_D50)

    def as_p3(rgb):
        lin = [srgb_to_linear(v / 255) for v in rgb]
        out = [sum(to_p3[r][c] * lin[c] for c in range(3)) for r in range(3)]
        return tuple(round(linear_to_srgb(min(1.0, max(0.0, v))) * 255) for v in out)

    colours = {c: as_p3(c) for _, c in base.getcolors(4096)}
    p3_img = Image.new("RGB", SIZE)
    raw = base.tobytes()
    p3_img.putdata([colours[tuple(raw[i:i + 3])] for i in range(0, len(raw), 3)])
    assert p3_img.getpixel((600, 100)) != base.getpixel((600, 100))
    buf = io.BytesIO()
    p3_img.save(buf, "PNG", icc_profile=display_p3_icc(p3))
    emit("img-21-colour-profile", cat, "sRGB against Display P3 with its profile", "Colour profile",
         "leave-alone", ("old.png", png_bytes(base)), ("new.png", buf.getvalue()), {},
         notes=["old.png stores sRGB values and no profile. new.png stores the same colours as "
                "Display P3 values, with a Display P3 profile (three colorants and the sRGB curve). "
                "Converted to sRGB, every pixel is within one level of old.png."],
         decisions=["Stage 5 decision 97"])

    big = (8200, 6200)
    shape = (3000, 2200, 2200, 1800)

    def huge(fill):
        img = Image.new("RGB", big, BG)
        x, y, w, h = shape
        ImageDraw.Draw(img).rectangle([x, y, x + w - 1, y + h - 1], fill=fill)
        buf = io.BytesIO()
        img.save(buf, "PNG", compress_level=9)
        return buf.getvalue()

    old_big, new_big = huge((30, 111, 217)), huge((240, 140, 30))
    emit("img-22-over-50mp", cat, "Pictures over 50 megapixels", "Large pictures", "find-it",
         ("old.png", old_big), ("new.png", new_big),
         {"changes": [area("Area changed", 1, shape, big)], "notices": [MSG_REDUCED]},
         notes=["8200 x 6200 pixels (50.84 megapixels) each, over the 50 megapixel limit, so both are "
                "compared at reduced size with the notice. Flat colour, so the files are small. The "
                "blue rectangle turns orange. The box is in real pixels; File details show 8200 x 6200."],
         decisions=["Stage 5 decision 99"])

    buf = io.BytesIO()
    base.save(buf, "JPEG", quality=95)
    emit("img-23-jpg-vs-png", cat, "JPG against PNG, same picture", "Cross-format", "find-it",
         ("old.jpg", buf.getvalue()), ("new.png", png_bytes(base)),
         {"changes": [change("Format changed", "Metadata", whole, oldValue="JPG", newValue="PNG")]},
         notes=["old.jpg is the scene saved as JPEG at quality 95; new.png is the same scene. "
                "Only compression noise differs in the pixels."])

    plain = Image.new("RGB", SIZE, BG)
    line = (400, 100, 2, 400)
    lined = plain.copy()
    x, y, w, h = line
    ImageDraw.Draw(lined).rectangle([x, y, x + w - 1, y + h - 1], fill=(40, 40, 40))
    emit("img-25-thin-line-added", cat, "Thin line added on plain background", "Thin edits", "find-it",
         ("old.png", png_bytes(plain)), ("new.png", png_bytes(lined)),
         {"changes": [area("Area added", 1, line, SIZE)]},
         notes=["A dark vertical line 2 pixels wide and 400 tall appears on a plain background. "
                "Same size, nothing resampled, so it is compared pixel to pixel and must be found."],
         decisions=["Stage 5 decision 102"])


def gen_images_real():
    """Real camera photos from Wikimedia Commons, licence CC0 (Stage 5 Part E). The photos are copied
    from tools/answer-key/real/ unchanged; only the re-saves and the one edit are made here."""
    cat = "Images"

    def resave(img, quality=90):
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=quality, exif=img.info.get("exif", b""),
                 icc_profile=img.info.get("icc_profile"))
        return buf.getvalue()

    src = REAL / "img-real-01" / "photo.jpg"
    old = src.read_bytes()
    photo = Image.open(io.BytesIO(old))
    photo.load()
    emit("img-real-01", cat, "Re-saved JPG, same picture", "Leave it alone (a real phone photo)",
         "leave-alone", ("old.jpg", old), ("new.jpg", resave(photo)), {},
         notes=["old.jpg is a phone photo (Samsung Galaxy A56 5G, 4000 x 2252), copied from "
                "tools/answer-key/real/img-real-01/ unchanged. new.jpg is the same photo decoded and "
                "saved again by Pillow at quality 90, with the same camera data. Only compression "
                "noise differs. Scored at the default sensitivity (decision 112)."])

    src = REAL / "img-real-02" / "photo.jpg"
    old = src.read_bytes()
    photo = Image.open(io.BytesIO(old))
    photo.load()
    edited = photo.copy()
    # One region edited, as with a clone brush: a hazy patch from the top left over the grassy foreground.
    source, target = (300, 200, 660, 440), (500, 1700)
    edited.paste(photo.crop(source), target)
    w, h = source[2] - source[0], source[3] - source[1]
    box = (target[0], target[1], w, h)
    emit("img-real-02", cat, "Real photo, one region edited", "Areas (a real camera photo)", "find-it",
         ("old.jpg", old), ("new.jpg", resave(edited)),
         {"changes": [area("Area changed", 1, box, photo.size)]},
         notes=["old.jpg is a camera photo (Nikon D90, 3506 x 2329), copied from "
                "tools/answer-key/real/img-real-02/ unchanged. new.jpg is the same photo with a "
                "360 x 240 patch from the top left pasted over the grassy foreground at x 500, y 1700, "
                "then saved by Pillow at quality 90 with the same camera data. The photo's own "
                "compression noise elsewhere is not a change. (A first edit on the smooth forest slope was read as "
                "Area added at the default: its old pixels sit within the cut-off of the surrounding "
                "colour, so the old side counts as plain, decision 112.)"])

    # Stage 5 decision 124: pictures of different sizes and different sharpness.
    whole = "Whole file"

    def dims(img):
        return f"{img.size[0]} × {img.size[1]}"

    src = REAL / "img-real-01" / "photo.jpg"
    new = src.read_bytes()
    photo = Image.open(io.BytesIO(new))
    photo.load()
    soft = photo.resize((1000, 563), Image.BOX).filter(ImageFilter.GaussianBlur(1.2))
    soft.info = photo.info
    emit("img-26-upscaled-soft", cat, "Different size, soft against sharp", "Area average and sharpness matching",
         "find-it", ("old.jpg", resave(soft, 50)), ("new.jpg", new),
         {"changes": [change("Dimensions changed", "Metadata", whole, oldValue=dims(soft), newValue=dims(photo))]},
         notes=["new.jpg is the img-real-01 phone photo (4000 x 2252), copied unchanged. old.jpg is it reduced "
                "to a quarter (1000 x 563) with an area average, blurred by 1.2 of its own pixels and saved by "
                "Pillow at quality 50 with the same camera data, so the new picture is 4 times larger and much "
                "sharper, as an upscaler's output is. Only the canvas size differs. Without the area average "
                "and the sharpness matching the comparison gave 10 Area cards here."],
         decisions=["Stage 5 decision 124"])

    src = REAL / "img-real-02" / "photo.jpg"
    old = src.read_bytes()
    photo = Image.open(io.BytesIO(old))
    photo.load()
    edited = photo.copy()
    edited.paste(photo.crop((300, 200, 660, 440)), (500, 1700))
    half = edited.resize((1753, 1165), Image.BOX)
    half.info = photo.info
    emit("img-27-resized-with-edit", cat, "Different size, one region edited", "A real edit through the area average",
         "find-it", ("old.jpg", old), ("new.jpg", resave(half)),
         {"changes": [change("Dimensions changed", "Metadata", whole, oldValue=dims(photo), newValue=dims(half)),
                      area("Area changed", 1, (250, 850, 180, 120), half.size)]},
         notes=["old.jpg is the img-real-02 camera photo (3506 x 2329), copied unchanged. new.jpg is "
                "img-real-02's edited photo (the 360 x 240 patch pasted at x 500, y 1700) reduced to half "
                "(1753 x 1165) with an area average and saved by Pillow at quality 90 with the same camera "
                "data. The edit must still be found; its box is in the new picture's pixels."],
         decisions=["Stage 5 decision 124"])

    src = REAL / "img-real-01" / "photo.jpg"
    photo = Image.open(io.BytesIO(src.read_bytes()))
    photo.load()
    sharp_old = photo.resize((2000, 1126), Image.BOX)
    sharp_old.info = photo.info
    small = photo.resize((500, 282), Image.BOX).filter(ImageFilter.GaussianBlur(0.8))
    small.info = photo.info
    emit("img-28-downscaled-soft", cat, "Different size, sharp against soft", "Sharpness matching, other direction",
         "find-it", ("old.jpg", resave(sharp_old)), ("new.jpg", resave(small, 60)),
         {"changes": [change("Dimensions changed", "Metadata", whole, oldValue=dims(sharp_old), newValue=dims(small))]},
         notes=["Both from the img-real-01 phone photo. old.jpg is it reduced to 2000 x 1126 with an area average, "
                "saved at quality 90. new.jpg is it reduced to 500 x 282, blurred by 0.8 of its own pixels and "
                "saved at quality 60, both by Pillow with the same camera data. The new picture is 4 times "
                "smaller and softer, so it is sampled up into the old frame and the old side is blurred to "
                "match. Only the canvas size differs. Without the sharpness matching the comparison gave "
                "2 Area cards here."],
         decisions=["Stage 5 decision 124"])


# --------------------------------------------------------------------------
# Real photographs with spot-the-difference edits (Part R)
# --------------------------------------------------------------------------

# The engine's own measure and rules, so the labels in expected.json follow
# SPEC 3.8 and not a guess: the YIQ distance of decision 100, the cut-off byte
# of the default sensitivity (0.1235, SPEC decision 112) and the ring rule of
# plan 3.7 (95% of the changed pixels match the ring's main colour).
YIQ_WY, YIQ_WI, YIQ_WQ = 0.5053, 0.299, 0.1957
CUT_BYTE = 31                     # cutoffByte(0.1235)
MATCH_LIMIT = YIQ_WY * (CUT_BYTE + 0.5) ** 2
MERGE_MIN_PX, MERGE_SHARE = 4, 0.01


def yiq_distance(a, b):
    """The YIQ distance of decision 100 (0 identical, 1 black against white is 255 * 255 here)."""
    dr, dg, db = a[0] - b[0], a[1] - b[1], a[2] - b[2]
    y = 0.29889531 * dr + 0.58662247 * dg + 0.11448223 * db
    i = 0.59597799 * dr - 0.2741761 * dg - 0.32180189 * db
    q = 0.21147017 * dr - 0.52261711 * dg + 0.31114694 * db
    return YIQ_WY * y * y + YIQ_WI * i * i + YIQ_WQ * q * q


def merge_distance(size):
    """The engine's merge distance (plan 3.7): the ring around an area."""
    return max(MERGE_MIN_PX, round(MERGE_SHARE * min(size)))


def ring_main_colour(img, box):
    """The engine's ringColour (plan 3.7): the commonest colour bucket in the ring around a
    box, averaged. The ring is the box grown by the merge distance."""
    x, y, w, h = box
    reach = merge_distance(img.size)
    px = img.load()
    counts, sums = {}, {}
    for yy in range(max(0, y - reach), min(img.size[1], y + h + reach)):
        for xx in range(max(0, x - reach), min(img.size[0], x + w + reach)):
            if x <= xx < x + w and y <= yy < y + h:
                continue
            c = px[xx, yy]
            key = ((c[0] >> 4) << 8) | ((c[1] >> 4) << 4) | (c[2] >> 4)
            counts[key] = counts.get(key, 0) + 1
            s = sums.setdefault(key, [0, 0, 0])
            s[0] += c[0]
            s[1] += c[1]
            s[2] += c[2]
    best = max(counts, key=lambda k: counts[k])
    s = sums[best]
    n = counts[best]
    return (round(s[0] / n), round(s[1] / n), round(s[2] / n))


def changed_bounds(old, new, box):
    """The tight bounds of the pixels that changed inside a box, as the engine's blob sees them."""
    po, pn = old.load(), new.load()
    x, y, w, h = box
    x0 = y0 = x1 = y1 = None
    for yy in range(y, y + h):
        for xx in range(x, x + w):
            if yiq_distance(po[xx, yy], pn[xx, yy]) >= MATCH_LIMIT:
                x0 = xx if x0 is None else min(x0, xx)
                x1 = xx if x1 is None else max(x1, xx)
                y0 = yy if y0 is None else min(y0, yy)
                y1 = yy if y1 is None else max(y1, yy)
    return None if x0 is None else (x0, y0, x1 - x0 + 1, y1 - y0 + 1)


def fill_from_around(img, box):
    """Remove an object: fill its place with the main colour of the area around it.

    The colour comes from the engine's own ring rule, so the new side of the
    area is plain and the area reads as Area removed (SPEC 3.8)."""
    x, y, w, h = box
    region = img.crop((x, y, x + w, y + h))
    mean = sum(region.resize((1, 1), Image.BOX).getpixel((0, 0))) // 3
    probe = img.copy()
    probe.paste((0, 0, 0) if mean > 380 else (255, 255, 255), (x, y, x + w, y + h))
    tight = changed_bounds(img, probe, box)
    colour = ring_main_colour(img, tight)
    out = img.copy()
    out.paste(colour, (x, y, x + w, y + h))
    return out


def recolour_in_box(img, box, keep):
    """Recolour the pixels in a box that pass a test: their red and blue are swapped, so a red
    thing turns blue and keeps its shading."""
    px = img.load()
    out = img.copy()
    op = out.load()
    x, y, w, h = box
    for yy in range(y, y + h):
        for xx in range(x, x + w):
            if keep(xx, yy, px[xx, yy]):
                op[xx, yy] = (px[xx, yy][2], px[xx, yy][1], px[xx, yy][0])
    return out


def copy_object(img, corners, dest, shape="polygon"):
    """Copy an object to a new place. `corners` are the object's bounds in the picture;
    the copy keeps the object's shape and is pasted with a soft edge."""
    x0 = min(c[0] for c in corners)
    y0 = min(c[1] for c in corners)
    x1 = max(c[0] for c in corners)
    y1 = max(c[1] for c in corners)
    patch = img.crop((x0, y0, x1, y1))
    mask = Image.new("L", (x1 - x0, y1 - y0), 0)
    if shape == "ellipse":
        ImageDraw.Draw(mask).ellipse([0, 0, x1 - x0 - 1, y1 - y0 - 1], fill=255)
    else:
        ImageDraw.Draw(mask).polygon([(c[0] - x0, c[1] - y0) for c in corners], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(1.0))
    out = img.copy()
    out.paste(patch, dest, mask)
    return out


def gen_images_real_photos():
    """Real photographs with spot-the-difference edits (Part R).

    The photos are free to use and edit: CC0 files from Wikimedia Commons (see
    answer-key/CREDITS.md). They are copied from tools/answer-key/real/ unchanged;
    the edits are made here, by code, on real objects in the pictures.
    """
    cat = "Images"

    def photo(pid):
        img = Image.open(REAL / pid / "photo.jpg")
        img.load()
        return img

    def resave(img, quality=90):
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=quality, optimize=True)
        return buf.getvalue()

    # img-29-real-street: a street with a taxi. One object recoloured.
    pid = "img-29-real-street"
    picture = photo(pid)
    taxi = (1730, 875, 190, 120)
    edited = recolour_in_box(picture, taxi,
                             lambda x, y, c: c[0] > 70 and c[1] > 45 and c[0] - c[2] > 35
                             and c[1] - c[2] > 12 and c[0] - c[1] < 100)
    emit(pid, cat, "Real photo, one object recoloured", "Areas (a real street photo)", "find-it",
         ("old.jpg", (REAL / pid / "photo.jpg").read_bytes()), ("new.jpg", resave(edited)),
         {"changes": [area("Area changed", 1, taxi, picture.size)]},
         notes=["old.jpg is a street photo in New York (People crossing street, Unsplash), "
                "copied from tools/answer-key/real/img-29-real-street/ unchanged. new.jpg is the same "
                "picture with the yellow taxi at the right edge recoloured blue: the red and the blue of "
                "every yellow pixel of the taxi's body are swapped, so the taxi keeps its shading. The "
                "roof of the taxi is a separate yellow patch and is not touched, so there is one area."])

    # img-30-real-room: a room. One small object removed.
    pid = "img-30-real-room"
    picture = photo(pid)
    cup = (764, 878, 40, 50)
    edited = fill_from_around(picture, cup)
    emit(pid, cat, "Real photo, one object removed", "Areas (a real room photo)", "find-it",
         ("old.jpg", (REAL / pid / "photo.jpg").read_bytes()), ("new.jpg", resave(edited)),
         {"changes": [area("Area removed", 1, cup, picture.size)]},
         notes=["old.jpg is a living room (The living room that needs houseplants), copied from "
                "tools/answer-key/real/img-30-real-room/ unchanged. new.jpg is the same picture with the "
                "yellow cup on the glass table removed: its place is filled with the main colour of the "
                "area around it, the pale blue-white of the window behind (the engine's own ring rule, "
                "plan 3.7), so the area reads as Area removed."])

    # img-31-real-table: a kitchen table. One object copied to a new place.
    pid = "img-31-real-table"
    picture = photo(pid)
    egg = [(318, 468), (448, 468), (448, 640), (318, 640)]
    dest = (905, 900)
    dest_box = (905, 900, 130, 172)
    edited = copy_object(picture, egg, dest, shape="ellipse")
    emit(pid, cat, "Real photo, one object copied to a new place", "Areas (a real table photo)", "find-it",
         ("old.jpg", (REAL / pid / "photo.jpg").read_bytes()), ("new.jpg", resave(edited)),
         {"changes": [area("Area changed", 1, dest_box, picture.size)]},
         notes=["old.jpg is a kitchen table (Kitchen table, Unsplash), copied from "
                "tools/answer-key/real/img-31-real-table/ unchanged. new.jpg is the same picture with a "
                "second black egg: the egg on the right of the pair of eggs is copied to the bare wood "
                "of the table in the foreground, its shape kept with a soft edge. The wood there is not "
                "a plain colour, so under the plain-region rule of SPEC 3.8 (decision 117) the area "
                "reads as Area changed, not Area added: a region that had content has different content."],
         decisions=["Stage 5 decision 117"])

    # img-32-real-landscape: a landscape. The same picture saved again, nothing changed.
    pid = "img-32-real-landscape"
    picture = photo(pid)
    emit(pid, cat, "Real photo, saved again at another quality", "Leave it alone (a real landscape photo)",
         "leave-alone", ("old.jpg", (REAL / pid / "photo.jpg").read_bytes()),
         ("new.jpg", resave(picture, 85)), {},
         notes=["old.jpg is a boathouse on a mountain lake (Boathouse on a mountain lake, Unsplash), copied "
                "from tools/answer-key/real/img-32-real-landscape/ unchanged. new.jpg is the same picture "
                "decoded and saved again by Pillow at quality 85. Nothing is changed in it. The sky and the "
                "lake are smooth, so this is the hardest of the six for false alarms. Scored at the default "
                "sensitivity (decision 112)."])

    # img-33-real-sign: a shop sign with text. The text is removed.
    pid = "img-33-real-sign"
    picture = photo(pid)
    number = (1762, 578, 128, 52)
    edited = fill_from_around(picture, number)
    emit(pid, cat, "Real photo, text removed from a sign", "Areas (a real shop sign)", "find-it",
         ("old.jpg", (REAL / pid / "photo.jpg").read_bytes()), ("new.jpg", resave(edited)),
         {"changes": [area("Area removed", 1, number, picture.size)]},
         notes=["old.jpg is the sign of a bakery in Hong Kong (Sang Lung Bakery shop sign), copied from "
                "tools/answer-key/real/img-33-real-sign/ unchanged. new.jpg is the same picture with the "
                "small red text 66 (the street number) taken off the yellow sign: its place is filled with "
                "the main colour of the yellow around it, so the area reads as Area removed. The rest of "
                "the sign, with its four big characters, is untouched."])

    # img-34-real-market: a market stall. Three edits in one picture.
    pid = "img-34-real-market"
    picture = photo(pid)
    apron = (1070, 400, 200, 204)
    card = (884, 492, 142, 106)
    copy_corners = [(675, 468), (799, 479), (795, 551), (670, 543)]
    copy_dest = (30, 1130)
    copy_box = (30, 1130, 132, 90)
    edited = recolour_in_box(picture, apron,
                             lambda x, y, c: (x < 1170 or y < 520)
                             and c[0] > 110 and c[0] - c[1] > 55 and c[0] - c[2] > 45)
    edited = fill_from_around(edited, card)
    edited = copy_object(edited, copy_corners, copy_dest)
    emit(pid, cat, "Real photo, three edits in one picture", "Areas (a real market photo)", "find-it",
         ("old.jpg", (REAL / pid / "photo.jpg").read_bytes()), ("new.jpg", resave(edited)),
         {"changes": [area("Area changed", 1, apron, picture.size),
                      area("Area removed", 2, card, picture.size),
                      area("Area changed", 3, copy_box, picture.size)]},
         notes=["old.jpg is a fish stall in Bolton Market (Fish stall in Bolton Market), copied from "
                "tools/answer-key/real/img-34-real-market/ unchanged. new.jpg is the same picture with "
                "three edits: the red stripes of the fishmonger's apron are blue, the MACKEREL price card "
                "is gone (its place is filled with the main colour of the area around it, the dark green "
                "of the net bags behind), and a copy of the RED FISH price card lies on the conger eel at "
                "the bottom left. The areas are numbered top to bottom (SPEC 3.8), so the apron is Area 1, "
                "the MACKEREL card Area 2 and the copied card Area 3. The wood and the eel are not plain "
                "colours, so under the plain-region rule of SPEC 3.8 (decision 117) the apron and the "
                "copied card read as Area changed."],
         decisions=["Stage 5 decision 117"])


def gen_images_low_labels():
    """The labels of small picture areas at Low (Stage 10 Part F, SPEC decision 194).

    Three real photographs with the edits that made the label wrong at the Low end of the
    sensitivity slider (the three scratch pairs of the real-world tests, G2), and one with an edit
    over clear sky, where the plain-region rule is right (SPEC decision 117). The photographs are
    free to use and edit: CC0 files from Wikimedia Commons or public domain (see
    answer-key/CREDITS.md)."""
    cat = "Images"
    low = {"sensitivity": 0.5}

    def photo(pid):
        img = Image.open(REAL / pid / "photo.jpg")
        img.load()
        return img

    def resave(img, quality=92):
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=quality, optimize=True)
        return buf.getvalue()

    # img-36-real-group-retouch: a retouch. One box of the picture is smoothed.
    pid = "img-36-real-group-retouch"
    picture = photo(pid)
    box = (844, 394, 150, 150)
    x, y, w, h = box
    smoothed = picture.filter(ImageFilter.GaussianBlur(2.5))
    edited = picture.copy()
    edited.paste(smoothed.crop((x, y, x + w, y + h)), (x, y))
    emit(pid, cat, "Real photo, one region retouched", "Areas (a real photo), the label at Low",
         "find-it", ("old.jpg", (REAL / pid / "photo.jpg").read_bytes()), ("new.jpg", resave(edited)),
         {"changes": [area("Area changed", 1, box, picture.size)]}, options=low,
         notes=["old.jpg is a group photo in front of a war memorial (Black Watch group photo at "
                "statue), copied from tools/answer-key/real/img-36-real-group-retouch/ unchanged. "
                "new.jpg is the same picture with one 150 x 150 box (the statue and the tree behind "
                "it) smoothed by a Gaussian blur of 2.5 pixels, then saved by Pillow at quality 92. "
                "The area is a small one (0.8% of the picture), so its label is decided by the two "
                "sides' own structure (SPEC decision 194): Area changed at the Low end of the "
                "slider, where the plain-region rule alone read Area removed."],
         decisions=["Stage 10 decision 194"])

    # img-37-real-waterfall-clone: a removal by the clone brush.
    pid = "img-37-real-waterfall-clone"
    picture = photo(pid)
    box = (1010, 707, 121, 101)
    x, y, w, h = box
    edited = picture.copy()
    edited.paste(picture.crop((x - 202, y, x - 202 + w, y + h)), (x, y))
    emit(pid, cat, "Real photo, one region cloned away", "Areas (a real photo), the label at Low",
         "find-it", ("old.jpg", (REAL / pid / "photo.jpg").read_bytes()), ("new.jpg", resave(edited)),
         {"changes": [area("Area changed", 1, box, picture.size)]}, options=low,
         notes=["old.jpg is a waterfall in a forest (Waterfall in forest), copied from "
                "tools/answer-key/real/img-37-real-waterfall-clone/ unchanged. new.jpg is the same "
                "picture with one 121 x 101 box (the rock at the right of the falling water) filled "
                "with the texture of the water 202 pixels to its left, as a clone brush does, then "
                "saved by Pillow at quality 92. The area is a small one (0.5% of the picture), so "
                "its label is decided by the two sides' own structure (SPEC decision 194): Area "
                "changed at the Low end of the slider, where the plain-region rule alone read Area "
                "added."],
         decisions=["Stage 10 decision 194"])

    # img-38-real-map-road: a red road drawn on an old map.
    pid = "img-38-real-map-road"
    picture = photo(pid)
    road = (954, 1192, 398, 239)
    edited = picture.copy()
    d = ImageDraw.Draw(edited)
    # The road of the scratch pair: a curve across the box, in red, with its name under it.
    curve = [(road[0] + 8, road[1] + 207), (road[0] + 119, road[1] + 159), (road[0] + 199, road[1] + 95),
             (road[0] + 390, road[1] + 32)]
    d.line(curve, fill=(214, 40, 40), width=8, joint="curve")
    font = ImageFont.truetype(FONT_DEJAVU_BOLD, 27)
    d.text((road[0] + 143, road[1] + 183), "NEW ROAD", font=font, fill=(214, 40, 40))
    emit(pid, cat, "Real photo, a road drawn on an old map", "Areas (a real photo), the label at Low",
         "find-it", ("old.jpg", (REAL / pid / "photo.jpg").read_bytes()), ("new.jpg", resave(edited)),
         {"changes": [area("Area changed", 1, (954, 1224, 398, 190), picture.size)]}, options=low,
         notes=["old.jpg is a topographic map of Michigan from 1906 (USGS topographic map, Michigan, "
                "Wyandotte quadrangle), copied from tools/answer-key/real/img-38-real-map-road/ "
                "unchanged. new.jpg is the same map with a red road and its name drawn on it in one "
                "398 x 239 box, then saved by Pillow at quality 92. The area is a small one (1.6% of "
                "the picture), so its label is decided by the two sides' own structure (SPEC decision "
                "194): Area changed at the Low end of the slider, where the plain-region rule alone "
                "read Area added."],
         decisions=["Stage 10 decision 194"])

    # img-39-real-clear-sky: an edit over clear sky, where the plain-region rule is right.
    pid = "img-39-real-clear-sky"
    source = "img-32-real-landscape"
    picture = photo(source)
    sky = (620, 20, 500, 300)
    x, y, w, h = sky
    haze = picture.crop((x, y, x + w, y + h)).filter(ImageFilter.GaussianBlur(18)).point(
        lambda v: int(v * 0.25))
    edited = picture.copy()
    edited.paste(haze, (x, y))
    emit(pid, cat, "Real photo, a dark patch over clear sky", "Areas (a real photo), the label at Low",
         "find-it", ("old.jpg", (REAL / source / "photo.jpg").read_bytes()), ("new.jpg", resave(edited)),
         {"changes": [area("Area added", 1, sky, picture.size)]}, options=low,
         notes=["old.jpg is a boathouse on a mountain lake (Boathouse on a mountain lake), the same "
                "photograph as img-32-real-landscape, copied from "
                "tools/answer-key/real/img-32-real-landscape/ unchanged. new.jpg is the same picture "
                "with a dark patch of 500 x 300 pixels pasted over the clear sky (a blurred copy of "
                "the sky there at a quarter of its brightness), then saved by Pillow at quality 92. "
                "The area is a big one (6.1% of the picture), so the plain-region rule of SPEC 3.8 "
                "decides its label (decision 117): the sky there is one smooth colour, so the old side "
                "is plain and the patch reads as Area added, at every slider position."],
         decisions=["Stage 5 decision 117", "Stage 10 decision 194"])


def gen_images_part_d():
    """Pairs added in Stage 5 Part D (docs/STAGE5_PLAN.md section 4.2)."""
    cat = "Images"
    whole = "Whole file"
    base = scene()
    emit("img-24-cropped", cat, "Canvas cut, content not scaled", "Crop", "find-it",
         ("old.png", png_bytes(base)), ("new.png", png_bytes(base.crop((0, 0, 600, 600)))),
         {"changes": [change("Dimensions changed", "Metadata", whole,
                             oldValue="800 × 600", newValue="600 × 600")]},
         notes=["new.png is the left 600 x 600 of old.png, cut, not scaled. The canvas change "
                "explains it, so Dimensions changed is the only change: no Image shifted or "
                "Image scaled."],
         decisions=["Stage 5 decision 92"])


def gen_word_layout():
    """Stage 6 Part H: Word section page layout (SPEC decision 150). Synthetic, no people."""
    cat = "Word"
    body = [w_para("The visitor centre opens in the spring.")]
    margins = ('<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" '
               'w:header="708" w:footer="708" w:gutter="0"/>')
    a4_portrait = f'<w:pgSz w:w="11906" w:h="16838"/>{margins}'
    a4_landscape = f'<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>{margins}'
    us_letter = f'<w:pgSz w:w="12240" w:h="15840"/>{margins}'

    def pair(old_setup, new_setup):
        return (build_docx(body, "Visitor centre", page_setup=old_setup),
                build_docx(body, "Visitor centre", page_setup=new_setup))

    old, new = pair(a4_portrait, a4_landscape)
    emit("docx-15-orientation", cat, "Page layout changed", "Pages and layout", "find-it",
         ("old.docx", old), ("new.docx", new),
         {"changes": [change("Page layout changed", "Page", "Section 1",
                             oldValue="Portrait", newValue="Landscape")]},
         notes=["One section rotated from A4 portrait to A4 landscape (Stage 6 Part H, "
                "SPEC decision 150). Located by its section, with the old and new values."],
         decisions=["Stage 6 decision 150"])

    old, new = pair(a4_portrait, us_letter)
    emit("docx-16-page-size", cat, "Page layout changed", "Pages and layout", "find-it",
         ("old.docx", old), ("new.docx", new),
         {"changes": [change("Page layout changed", "Page", "Section 1",
                             oldValue="A4", newValue="US Letter")]},
         notes=["One section's paper size changed from A4 to US Letter, same orientation."],
         decisions=["Stage 6 decision 150"])

    # The same layout written two ways (element and attribute order, and w:orient
    # present on one side only) is no change at all.
    two_ways = (f'<w:pgMar w:left="1440" w:bottom="1440" w:right="1440" w:top="1440"/>'
                f'<w:pgSz w:h="11906" w:w="16838" w:orient="landscape"/>')
    old, new = pair(f'<w:pgSz w:w="16838" w:h="11906"/>{margins}', two_ways)
    emit("docx-17-layout-reordered", cat, "Page layout changed", "Leave it alone", "leave-alone",
         ("old.docx", old), ("new.docx", new), {"changes": []},
         notes=["The same A4 landscape section, written with a different element and "
                "attribute order and with w:orient on one side only, is no change."],
         decisions=["Stage 6 decision 150"])

    # Neither file has a valid page size: no card, so the pair stays leave-alone. The old file's
    # negative width keeps its byte length (and so its expected.json) unchanged.
    invalid = '<w:pgSz w:w="-5" w:h="999999999"/><w:pgMar w:top="-1" w:right="999999999"/>'
    negative = f'<w:pgSz w:w="-9999" w:h="16838"/>{margins}'
    old, new = pair(negative, invalid)
    emit("docx-18-layout-invalid", cat, "Page layout changed", "Leave it alone", "leave-alone",
         ("old.docx", old), ("new.docx", new), {"changes": []},
         notes=["A section whose w:pgSz has a negative width and an absurd height, and whose "
                "w:pgMar has absurd margins, is skipped safely: no crash, no false card."],
         decisions=["Stage 6 decision 150"])

    # Only the old file sets a page size: one card, "not set" for the side with none (decision 150 follow-up).
    no_size = f'<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>'
    old, new = pair(a4_portrait, no_size)
    emit("docx-19-page-size-not-set", cat, "Page layout changed", "Pages and layout", "find-it",
         ("old.docx", old), ("new.docx", new),
         {"changes": [change("Page layout changed", "Page", "Section 1",
                             oldValue="A4 Portrait", newValue="not set")]},
         notes=["One section has A4 portrait set; the other sets no w:pgSz at all, so exactly one "
                "file has a valid page size: one Page layout changed card, 'not set' for the side "
                "that sets none (Stage 6 Part H follow-up, SPEC decision 150)."],
         decisions=["Stage 6 decision 150"])


def gen_pdf_scans_limit():
    """pdf-28: the refusal of a file with more scanned pages than the limit (Stage 7 Part F).

    The limit is 50 scanned pages a file (plan decision 5), and a file over it is refused
    before anything is read, with the wording the owner approved (plan decision 13).
    """
    cat = "PDF"
    # A small page, so 51 scans of it stay small in the repository.
    small = (200, 260)

    def many_scans(count, seed, angle=0.35):
        """`count` scanned pages: each its own picture of its own small sheet."""
        pages, images = [], {}
        for k in range(1, count + 1):
            name = f"Scan{k}"
            ops = [("text", 20, 200, "F2", 14, f"Sheet {k}"),
                   ("text", 20, 170, "F1", 10, "Record of the works")]
            images[name] = scan_xobject(scan_render(ops, seed + k, small[0], small[1],
                                                     dpi=100, angle=angle))
            pages.append([("image", name, 0, 0, small[0], small[1])])
        return build_pdf(pages, images=images, title="Scanned document", page_size=small)

    emit("pdf-28-too-many-scanned-pages", cat, "Too many scanned pages", "Limits", "safety",
         ("old.pdf", many_scans(51, 61, 0.35)), ("new.pdf", many_scans(51, 71, -0.3)),
         {"outcome": "refuse", "file": "old",
          "message": "This PDF has 51 scanned pages. DiffDoc reads up to 50 scanned pages."},
         notes=["51 scanned pages in each file, one over the limit of 50 a file (plan "
                "decision 5). The file is refused before any page is drawn or read, so the "
                "reading engine is never asked for its files. The old file is the one named, "
                "because the old file is checked first (plan decision 13)."],
         decisions=["Stage 7 decision 5"])


# --------------------------------------------------------------------------
# Stage 8 (docs/STAGE8_PLAN.md section 5): the twelve pairs of the results stage.
# Every expected.json here is written from the edit made below, never from what
# the engine gives. They wait in FOR_LATER (scripts/eval.mjs) until Part C.
# --------------------------------------------------------------------------

SWAP_GROUP = "Q4 to Q1"


def lis_count(seq):
    """Length of the longest increasing run of `seq` and how many such runs there are."""
    best, ways = [], []
    for i, v in enumerate(seq):
        b, w = 1, 1
        for j in range(i):
            if seq[j] < v:
                if best[j] + 1 > b:
                    b, w = best[j] + 1, ways[j]
                elif best[j] + 1 == b:
                    w += ways[j]
        best.append(b)
        ways.append(w)
    top = max(best)
    return top, sum(w for b, w in zip(best, ways) if b == top)


def hundred_changes():
    """text-07: 100 real changes in a TXT file of 260 paragraphs.

    40 Text changed (one word swapped), 20 Paragraph removed, 20 Paragraph added,
    20 Paragraph moved. Every changed, removed and moved paragraph sits at an old
    index divisible by 3, so between any two of them there are two untouched
    paragraphs; every added or moved-in paragraph goes between two untouched ones.
    """
    rng = random.Random(807)
    adjs = ["amber", "ancient", "bright", "brisk", "calm", "careful", "clever", "crowded", "damp", "distant",
            "early", "eager", "faint", "fresh", "gentle", "golden", "hollow", "humble", "large", "late",
            "lively", "lonely", "narrow", "noisy", "patient", "plain", "proud", "quiet", "rapid", "rough",
            "rustic", "silver", "simple", "sleepy", "slender", "smooth", "steady", "sturdy", "sunny", "tidy"]
    swaps = ["cobalt", "crimson", "dusty", "frosty", "glossy", "hazy", "ivory", "jolly", "keen", "lucky",
             "misty", "nimble", "olive", "polished", "rosy", "scarlet", "snowy", "spotted", "teal", "velvet",
             "wise", "woolly", "zesty", "bold", "breezy", "chilly", "cosy", "dainty", "dreamy", "fancy",
             "fluffy", "grand", "happy", "icy", "merry", "mossy", "pale", "royal", "shiny", "witty"]
    nouns = ["barge", "bakery", "bridge", "cabin", "canal", "castle", "chapel", "cottage", "dairy", "ferry",
             "garden", "harbour", "kiosk", "library", "lighthouse", "market", "meadow", "mill", "museum", "orchard",
             "pier", "quarry", "school", "station", "stable", "theatre", "tower", "tram", "vineyard", "workshop"]
    verbs = ["opens", "closes", "welcomes visitors", "gets new paint", "needs repairs", "hosts a fair",
             "sells tickets", "lends tools", "plants trees", "rings a bell"]
    times = ["on Monday", "on Tuesday", "every spring", "after lunch", "before dawn", "in the autumn",
             "at noon", "each weekend", "in late summer", "on the first of May", "twice a year", "at dusk"]
    places = ["near the river", "by the old road", "in the north quarter", "beside the park", "on the hill",
              "behind the square", "at the harbour wall", "across the valley", "next to the school",
              "under the cliffs"]
    used, sentences, adj_of = set(), [], []

    def sentence(pool=adjs):
        while True:
            adj = rng.choice(pool)
            s = f"The {adj} {rng.choice(nouns)} {rng.choice(places)} {rng.choice(verbs)} {rng.choice(times)}."
            if s not in used:
                used.add(s)
                return s, adj

    n_old = 260
    for _ in range(n_old):
        s, a = sentence()
        sentences.append(s)
        adj_of.append(a)
    # Changed, removed and moved paragraphs: old indices 3, 6, ..., 240 in the cycle C R C M.
    specials = list(range(3, 243, 3))
    assert len(specials) == 80
    kinds = {p: "CRCM"[k % 4] for k, p in enumerate(specials)}
    changed = [p for p in specials if kinds[p] == "C"]
    removed = [p for p in specials if kinds[p] == "R"]
    moved = [p for p in specials if kinds[p] == "M"]
    assert (len(changed), len(removed), len(moved)) == (40, 20, 20)
    # Insert points: after old index 3k + 1, so between 3k + 1 and 3k + 2, both untouched.
    add_after = [3 * k + 1 for k in range(2, 86, 4)][:20]
    move_to = {}
    taken = set(add_after)
    for p in moved:
        target = p + 120 if p < 130 else p - 120
        k = (target - 1) // 3
        while 3 * k + 1 in taken:
            k += 1
        move_to[p] = 3 * k + 1
        taken.add(3 * k + 1)
    assert len(taken) == 40 and all(a % 3 == 1 and a + 1 < n_old for a in taken)
    swap_words = rng.sample(swaps, 40)
    new_text = {p: sentences[p].replace(f"The {adj_of[p]} ", f"The {w} ", 1) for p, w in zip(changed, swap_words)}
    # An added paragraph shares no word with any old paragraph, so it can only be an added one
    # (never a removed paragraph moved and edited).
    animals = ["badger", "beaver", "falcon", "fox", "hedgehog", "heron", "otter", "owl", "rabbit", "robin",
               "salmon", "squirrel", "swan", "toad", "weasel", "wren", "lynx", "mole", "newt", "stoat"]
    shades = ["Grey", "Brown", "Spotted", "Striped", "Young", "Aged", "Small", "Shy", "Tame", "Wild"]
    acts = ["sleeps", "hunts", "hides", "sings", "waits", "nests", "swims", "rests", "feeds", "roams"]
    spots = ["among reeds", "inside hedges", "along streams", "beneath oak roots", "within tall grass",
             "amid ferns", "around ponds", "upon mossy logs", "past midnight", "during storms"]
    added = [f"{shades[k % 10]} {animals[k]} {acts[(k * 3) % 10]} {spots[(k * 7) % 10]}." for k in range(20)]
    old_words = {w.strip(".").lower() for s in sentences for w in s.split()}
    assert not {w.strip(".").lower() for s in added for w in s.split()} & old_words
    # The new file, built from the old order.
    new = []
    for i in range(n_old):
        if kinds.get(i) not in ("R", "M"):
            new.append(("old", i))
        if i in add_after:
            new.append(("add", add_after.index(i)))
        for p, a in move_to.items():
            if a == i:
                new.append(("old", p))
    old_paras = sentences
    new_paras = [new_text.get(i, old_paras[i]) if kind == "old" else added[i] for kind, i in new]
    assert len(set(new_paras)) == len(new_paras) and not set(added) & set(old_paras)
    assert not set(new_text.values()) & set(old_paras)
    # Each move is a real move: the paragraphs both files keep, in new order, give one and only one
    # longest run in old order, and it leaves out exactly the 20 moved paragraphs.
    kept = [i for kind, i in new if kind == "old"]
    top, ways = lis_count(kept)
    assert (top, ways) == (len(kept) - 20, 1), (top, ways)
    pos = {i: k for k, (kind, i) in enumerate(new) if kind == "old"}
    for p in moved:
        assert abs(pos[p] - p) >= 100, p
    line = lambda k: 2 * k + 1
    changes = []
    for p in changed:
        changes.append(change("Text changed", "Text", f"Line {line(pos[p])}", oldValue=old_paras[p],
                              newValue=new_text[p], wordsRemoved=[adj_of[p]],
                              wordsAdded=[new_text[p].split()[1]]))
    for p in removed:
        changes.append(change("Paragraph removed", "Text", f"Line {line(p)}", oldValue=old_paras[p]))
    for k, (kind, i) in enumerate(new):
        if kind == "add":
            changes.append(change("Paragraph added", "Text", f"Line {line(k)}", newValue=added[i]))
    for p in moved:
        changes.append(change("Paragraph moved", "Text", f"Line {line(pos[p])}", oldLocation=f"Line {line(p)}",
                              newLocation=f"Line {line(pos[p])}", oldValue=old_paras[p], newValue=old_paras[p]))
    assert len(changes) == 100
    return text_bytes(old_paras), text_bytes(new_paras), changes


def gen_stage8():
    """Stage 8 Part B: the pairs of docs/STAGE8_PLAN.md section 5."""
    cat = "Text and Markdown"

    # text-07: the file the Stage 8 "done when" is walked on.
    old, new, changes = hundred_changes()
    emit("text-07-hundred-changes", cat, "Hundred changes", "A long change list", "find-it",
         ("old.txt", old), ("new.txt", new), {"changes": changes},
         notes=["100 real changes in a TXT file of 260 paragraphs: 40 Text changed (one word swapped), "
                "20 Paragraph removed, 20 Paragraph added and 20 Paragraph moved. Between any two touched "
                "paragraphs of the old file there are two untouched ones, and every new or moved-in "
                "paragraph sits between two untouched ones. An added paragraph shares no word with any "
                "paragraph of the old file, so it cannot be a removed one moved and edited.",
                "Each move is a real move: every moved paragraph lands at least 100 paragraphs from where "
                "it was, and the paragraphs both files keep have one and only one longest run in the same "
                "order, which leaves out exactly the 20 moved ones (the generator checks it).",
                "Scored in Stage 8 Part C (docs/STAGE8_PLAN.md section 5)."],
         decisions=["Stage 8 plan section 5"])

    # text-08: "Q4" became "Q1" in twelve places and nothing else.
    topics = ["sales", "hiring", "travel", "energy", "rent", "training", "marketing", "support", "repairs",
              "licences", "catering", "shipping"]
    fillers = ["The board meets in the large room on the second floor.",
               "Questions about this note go to the finance office.",
               "Every team lead reads this note before the review.",
               "Figures are rounded to the nearest thousand euros.",
               "The appendix lists the sources of each figure.",
               "Drafts are kept in the shared folder until approval."]

    def swap_doc(texts):
        out = []
        for k, t in enumerate(texts):
            out.append(t)
            if k < len(texts) - 1:
                out.append(fillers[k % len(fillers)] if k < len(fillers) else
                           f"Part {k + 1} of the notes ends here.")
        return out
    q4 = [f"The Q4 budget for {t} is set by the board." for t in topics]
    old_p, new_p = swap_doc(q4), swap_doc([s.replace("Q4", "Q1") for s in q4])
    assert sum(p.count("Q4") for p in old_p) == 12 and sum(p.count("Q1") for p in new_p) == 12
    assert [p.replace("Q4", "Q1") for p in old_p] == new_p
    changes = [change("Text changed", "Text", f"Line {line_of(old_p, k)}", oldValue=o, newValue=n,
                      wordsRemoved=["Q4"], wordsAdded=["Q1"], group=SWAP_GROUP)
               for k, (o, n) in enumerate(zip(old_p, new_p)) if o != n]
    assert len(changes) == 12
    emit("text-08-repeated-swap", cat, "Repeated swap", "Repeated-replacement group", "find-it",
         ("old.txt", text_bytes(old_p)), ("new.txt", text_bytes(new_p)), {"changes": changes},
         notes=["\"Q4\" became \"Q1\" in exactly twelve places, one per paragraph, and nothing else changed. "
                "The twelve Text changed cards share one group (Stage 8 plan decision 2); the summary still "
                "counts all twelve.",
                "Scored in Stage 8 Part C."],
         decisions=["Stage 8 plan decision 2"])

    # text-11: exact swaps mixed with two look-alikes; only the exact ones share a group.
    exact = [f"The Q4 plan for {t} is ready." for t in ("rent", "travel", "energy", "training")]
    lower = "The q4 plan for repairs is ready."
    other = "The Q4 plan for shipping is ready."
    old_l = [exact[0], fillers[0], lower, fillers[1], exact[1], fillers[2], other, fillers[3], exact[2],
             fillers[4], exact[3]]
    new_l = [p.replace("Q4", "Q1") if p in exact else p for p in old_l]
    new_l[old_l.index(lower)] = lower.replace("q4", "Q1")
    new_l[old_l.index(other)] = other.replace("Q4", "Q2")
    changes = []
    for k, (o, n) in enumerate(zip(old_l, new_l)):
        if o == n:
            continue
        removed_w = [w for w in o.split() if w not in n.split()]
        added_w = [w for w in n.split() if w not in o.split()]
        extra = {"group": SWAP_GROUP} if o in exact else {}
        changes.append(change("Text changed", "Text", f"Line {line_of(old_l, k)}", oldValue=o, newValue=n,
                              wordsRemoved=removed_w, wordsAdded=added_w, **extra))
    assert len(changes) == 6 and sum("group" in c for c in changes) == 4
    emit("text-11-lookalike-swaps", cat, "Look-alike swaps", "Repeated-replacement group", "find-it",
         ("old.txt", text_bytes(old_l)), ("new.txt", text_bytes(new_l)), {"changes": changes},
         notes=["\"Q4\" became \"Q1\" in four places, which share one group. One \"q4\" became \"Q1\" and one "
                "\"Q4\" became \"Q2\": neither is the same swap (exact and case-sensitive, Stage 8 plan "
                "decision 2), and each happens once, so neither is in a group.",
                "Scored in Stage 8 Part C."],
         decisions=["Stage 8 plan decision 2"])

    # text-09: only punctuation differs (none between digits).
    old_t = ["Please read the notes, then sign the form.",
             "The office is open on Monday, Wednesday and Friday.",
             "Bring your badge; the door is locked after six.",
             "Lunch is served in the hall at noon.",
             "Thank you for your help!"]
    new_t = ["Please read the notes then sign the form",
             "The office is open on Monday Wednesday and Friday.",
             "Bring your badge, the door is locked after six!",
             "Lunch is served in the hall at noon",
             "Thank you for your help."]
    emit("text-09-punctuation-only", cat, "Punctuation only", "Leave it alone", "leave-alone",
         ("old.txt", text_bytes(old_t)), ("new.txt", text_bytes(new_t)), {},
         options={"ignorePunctuation": True},
         notes=["Only punctuation marks differ: commas, full stops, a semicolon and an exclamation mark are "
                "added, removed or replaced. No mark sits between two digits and no spacing changes.",
                "Scored with the ignore-punctuation switch on, in Stage 8 Part C."],
         decisions=["Stage 8 plan decisions 5, 6"])

    # text-10: spacing noise in many lines, one real word change.
    base = ["The quarterly review is on Monday at ten.",
            "Bring the latest numbers and one question for the team.",
            "Coffee will be ready before the meeting starts.",
            "The room on the third floor has a projector.",
            "Slides go to the shared folder by Friday.",
            "Each team has ten minutes to present.",
            "Questions are taken at the end of each talk.",
            "The minutes are sent out the next morning.",
            "Parking is free for visitors after six.",
            "The next review is planned for June."]
    real_k = 4
    real_new = base[real_k].replace("Friday", "Thursday")
    noisy = []
    for k, s in enumerate(base):
        if k == real_k:
            noisy.append(real_new)
            continue
        w = s.split(" ")
        styles = [lambda w: "  ".join(w), lambda w: " ".join(w) + "   ", lambda w: "\t".join(w[:2]) + " " + " ".join(w[2:]),
                  lambda w: "  " + " ".join(w)]
        noisy.append(styles[k % 4](w))
    assert [" ".join(n.split()) for n in noisy] == [real_new if k == real_k else s for k, s in enumerate(base)]
    emit("text-10-spacing-and-real-edit", cat, "Spacing noise and one real edit", "Ignore spacing", "find-it",
         ("old.txt", text_bytes(base)), ("new.txt", text_bytes(noisy)),
         {"changes": [change("Text changed", "Text", f"Line {line_of(base, real_k)}", oldValue=base[real_k],
                             newValue=real_new, wordsRemoved=["Friday"], wordsAdded=["Thursday"])]},
         options={"ignoreSpacing": True},
         notes=["Nine of the ten lines differ only in spacing (double spaces, a tab, spaces at the start or "
                "end of the line); no blank line is added or removed, so every line keeps its number. Line 9 "
                "has one real change and no spacing noise: \"Friday\" became \"Thursday\".",
                "Scored with the ignore-spacing switch on, in Stage 8 Part C: the real change must still be "
                "found."],
         decisions=["Stage 8 plan decisions 5, 7"])

    # text-12: capitals differ in many lines, one real word change.
    caps = []
    for k, s in enumerate(base):
        if k == real_k:
            caps.append(real_new)
        elif k % 3 == 0:
            caps.append(s.upper())
        elif k % 3 == 1:
            caps.append(s.lower())
        else:
            caps.append(s.title())
    assert all(c != s for k, (c, s) in enumerate(zip(caps, base)) if k != real_k)
    assert [c.lower() for k, c in enumerate(caps) if k != real_k] == [s.lower() for k, s in enumerate(base) if k != real_k]
    emit("text-12-capitals-and-real-edit", cat, "Capitals noise and one real edit", "Ignore capitals", "find-it",
         ("old.txt", text_bytes(base)), ("new.txt", text_bytes(caps)),
         {"changes": [change("Text changed", "Text", f"Line {line_of(base, real_k)}", oldValue=base[real_k],
                             newValue=real_new, wordsRemoved=["Friday"], wordsAdded=["Thursday"])]},
         options={"ignoreCapitals": True},
         notes=["Nine of the ten lines differ only in capital letters (all capitals, all small letters, or "
                "each word capitalised). Line 9 has one real change and no capitals noise: \"Friday\" became "
                "\"Thursday\".",
                "Scored with the ignore-capitals switch on, in Stage 8 Part C: the real change must still be "
                "found."],
         decisions=["Stage 8 plan decisions 5, 7"])

    # text-13: punctuation between digits is never ignored.
    old_d = ["The rate rose to 1.5 per cent last year.",
             "Please send the forms, the receipts and the keys.",
             "The hall seats 1,000 people on the ground floor.",
             "Doors open at the side; the front stays shut.",
             "Thank you for coming!"]
    new_d = ["The rate rose to 15 per cent last year.",
             "Please send the forms the receipts and the keys.",
             "The hall seats 1000 people on the ground floor.",
             "Doors open at the side, the front stays shut.",
             "Thank you for coming."]
    emit("text-13-punctuation-between-digits", cat, "Punctuation between digits", "Ignore punctuation",
         "find-it", ("old.txt", text_bytes(old_d)), ("new.txt", text_bytes(new_d)),
         {"changes": [
             change("Text changed", "Text", "Line 1", oldValue=old_d[0], newValue=new_d[0],
                    wordsRemoved=["1", ".", "5"], wordsAdded=["15"]),
             change("Text changed", "Text", "Line 5", oldValue=old_d[2], newValue=new_d[2],
                    wordsRemoved=["1", ",", "000"], wordsAdded=["1000"])]},
         options={"ignorePunctuation": True},
         notes=["\"1.5\" became \"15\" and \"1,000\" became \"1000\": a dot or a comma between two digits "
                "changes the number, so both are changes even with the ignore-punctuation switch on (Stage 8 "
                "plan decision 6). The other three lines differ only in plain punctuation and are not "
                "reported with the switch on.",
                "Words and single punctuation marks are listed one by one, as the change card shows them "
                "(SPEC 3.1).",
                "Scored with the ignore-punctuation switch on, in Stage 8 Part C."],
         decisions=["Stage 8 plan decision 6"])

    # md-04: only bold and italic differ.
    old_m = ("# Release plan\n\nThe release goes out on the **first of June**.\n\n"
             "Please note that the *deadline* is firm.\n\nQuestions go to the release channel.\n\n"
             "- Test the **installer**\n- Write the notes\n")
    new_m = ("# Release plan\n\nThe release goes out on the *first of June*.\n\n"
             "Please note that the **deadline** is firm.\n\n*Questions* go to the release channel.\n\n"
             "- Test the installer\n- Write the **notes**\n")
    strip = lambda s: s.replace("**", "").replace("*", "")
    assert strip(old_m) == strip(new_m) and old_m != new_m
    emit("md-04-formatting-only", cat, "Formatting only", "Leave it alone", "leave-alone",
         ("old.md", old_m.encode()), ("new.md", new_m.encode()), {},
         options={"ignoreFormatting": True},
         notes=["Only bold and italic differ: bold becomes italic and italic becomes bold in two places, "
                "italic is added to one word, bold is taken off one list item and added to another. The "
                "wording, the headings and the list are the same.",
                "Scored with the new ignore-formatting switch on (Stage 8 plan decision 5), in Stage 8 Part C."],
         decisions=["Stage 8 plan decision 5"])

    # docx-20 and docx-21 (Word).
    wcat = "Word"
    h = lambda t: w_para(t, style="Heading1")
    body_old = "The Q4 results are ahead of plan."

    def report(quarter):
        return [h("Quarterly report"), w_para(body_old.replace("Q4", quarter)),
                w_table([["Quarter", "Units sold"], [quarter, "1,400"], ["Q3", "1,250"]]),
                w_para("Figures are rounded to the nearest unit.")]
    emit("docx-20-repeated-swap", wcat, "Repeated swap", "Repeated-replacement group", "find-it",
         ("old.docx", build_docx(report("Q4"), "Quarterly report", header=w_para("Acme Corp | Q4 report", style="Header"))),
         ("new.docx", build_docx(report("Q1"), "Quarterly report", header=w_para("Acme Corp | Q1 report", style="Header"))),
         {"changes": [
             change("Text changed", "Text", 'Under "Quarterly report"', oldValue=body_old,
                    newValue=body_old.replace("Q4", "Q1"), wordsRemoved=["Q4"], wordsAdded=["Q1"], group=SWAP_GROUP),
             change("Table row changed", "Table", "Table 1, row 2", oldValue="Q4 | 1,400", newValue="Q1 | 1,400",
                    cells=[{"column": 1, "header": "Quarter", "oldValue": "Q4", "newValue": "Q1"}], group=SWAP_GROUP),
             change("Header changed", "Text", "Header", oldValue="Acme Corp | Q4 report",
                    newValue="Acme Corp | Q1 report", group=SWAP_GROUP)]},
         notes=["\"Q4\" became \"Q1\" in three places: the body paragraph, the first cell of a table row and "
                "the header. Nothing else changed. The Text changed, Table row changed and Header changed "
                "cards share one group (Stage 8 plan decision 2: every text-bearing card).",
                "No page breaks, so the heading form and plain \"Header\" are used (SPEC section 5).",
                "Scored in Stage 8 Part C."],
         decisions=["Stage 8 plan decision 2"])

    def styled(variant):
        runs_a = [w_run("The "), w_run("estimate", {"font": "Arial"} if variant else None), w_run(" is final.")]
        runs_b = [w_run("The budget is "), w_run("approved", {"size": 28} if variant else None), w_run(".")]
        runs_c = [w_run("Send "), w_run("questions", {"color": "1E6FD9"} if variant else None),
                  w_run(" to the office.")]
        return [h("Budget note"), w_para(runs_a), w_para(runs_b), w_para(runs_c)]
    emit("docx-21-formatting-only", wcat, "Formatting only", "Leave it alone", "leave-alone",
         ("old.docx", build_docx(styled(False), "Budget note")),
         ("new.docx", build_docx(styled(True), "Budget note")), {},
         options={"ignoreFormatting": True},
         notes=["Only run formatting differs: one word's font becomes Arial, one word's size becomes 14 pt "
                "and one word's colour becomes #1E6FD9. Without the switch these are three Formatting changed "
                "cards (font, size, colour; SPEC decisions 37 and 53).",
                "Scored with the new ignore-formatting switch on (Stage 8 plan decision 5), in Stage 8 Part C."],
         decisions=["Stage 8 plan decision 5"])

    # pdf-33: the swap on each of three pages of a normal text PDF.
    pcat = "PDF"
    page_texts = ["The Q4 budget for the harbour works was agreed by the council.",
                  "The Q4 inspection of the bridge found no new cracks.",
                  "The Q4 report goes to the board with the other papers."]

    def pdf_blocks(quarter):
        out = [("h", "Harbour works")]
        for k, t in enumerate(page_texts):
            if k:
                out.append(("break",))
            out += [("p", t.replace("Q4", quarter)), ("p", REPORT[k])]
        return out
    old_pages, where = flow(pdf_blocks("Q4"))
    new_pages, where_new = flow(pdf_blocks("Q1"))
    assert where == where_new and len(old_pages) == 3
    emit("pdf-33-repeated-swap", pcat, "Repeated swap", "Repeated-replacement group", "find-it",
         ("old.pdf", build_pdf(old_pages)), ("new.pdf", build_pdf(new_pages)),
         {"changes": [change("Text changed", "Text", f"Page {k + 1}", oldValue=t, newValue=t.replace("Q4", "Q1"),
                             wordsRemoved=["Q4"], wordsAdded=["Q1"], group=SWAP_GROUP)
                      for k, t in enumerate(page_texts)]},
         notes=["A normal text PDF of three pages. \"Q4\" became \"Q1\" once on each page, in the first "
                "paragraph, and nothing else changed (the digits have the same width, so no line moves). "
                "The three cards share one group.",
                "Scored in Stage 8 Part C."],
         decisions=["Stage 8 plan decision 2"])

    # img-35: a real photo saved again (noise everywhere) with one small real edit.
    icat = "Images"
    src = REAL / "img-32-real-landscape" / "photo.jpg"
    picture = Image.open(src)
    picture.load()
    shutter = (1255, 965, 22, 84)
    # The shutter is dark red (about 67, 35, 43); swapping red and blue stays under the default
    # cut-off, so it is painted light blue instead, each pixel scaled by its own brightness so the
    # grain of the wood stays.
    edited = picture.copy()
    px, ep = picture.load(), edited.load()
    sx, sy, sw, sh = shutter
    painted = 0
    for yy in range(sy, sy + sh):
        for xx in range(sx, sx + sw):
            c = px[xx, yy]
            if c[0] - c[1] > 25 and c[0] - c[2] > 15:
                f = sum(c) / 145
                ep[xx, yy] = (min(255, round(70 * f)), min(255, round(140 * f)), min(255, round(220 * f)))
                painted += 1
    assert painted > 600, painted
    assert changed_bounds(picture, edited, shutter) is not None
    buf = io.BytesIO()
    edited.save(buf, "JPEG", quality=85, optimize=True)
    emit("img-35-noise-and-small-edit", icat, "Noise everywhere and one small edit", "Ignore tiny pixel noise",
         "find-it", ("old.jpg", src.read_bytes()), ("new.jpg", buf.getvalue()),
         {"changes": [area("Area changed", 1, shutter, picture.size)]},
         notes=["old.jpg is the real boathouse photo of img-32 (Boathouse on a mountain lake, Unsplash, CC0), "
                "copied from tools/answer-key/real/img-32-real-landscape/ unchanged. new.jpg is the same "
                "picture with one small edit, then decoded and saved again by Pillow at quality 85, so JPEG "
                "noise is everywhere (img-32 shows that noise alone gives no card at the default).",
                "The edit: the red shutter on the right of the boathouse's right window is painted light "
                "blue (each red pixel of it becomes light blue scaled by its own brightness, so it keeps "
                "its grain). The shutter and the wood "
                "around it are not plain, so under the plain-region rule of SPEC 3.8 (decision 117) the area "
                "reads as Area changed.",
                "Scored at the default sensitivity (options {}), in Stage 8 Part C (Stage 8 plan decision 8)."],
         decisions=["Stage 5 decision 117", "Stage 8 plan decision 8"])



# The hostile pairs of Stage 10 Part C (the plan's Part C and SPEC decision 187).
# --------------------------------------------------------------------------

HOSTILE_BUILDER = "scripts/build-hostile-files.mjs"
# The Markdown nesting limit (SPEC Stage 10 decision 187), in limits.ts.
MD_MAX_DEPTH = 256

# The XMP a picture's metadata holds: a script that must never run.
XMP_SCRIPT = (
    '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>'
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">'
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description>'
    '<dc:description xmlns:dc="http://purl.org/dc/elements/1.1/"><rdf:Alt>'
    '<rdf:li xml:lang="x-default">&lt;script&gt;alert(\'DiffDoc answer key: this script must '
    'never run\')&lt;/script&gt;</rdf:li></rdf:Alt></dc:description>'
    '</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>')

# The plain text every text pair starts from.
TXT_OLD = b"The harbour bridge inspection is on Friday.\n"
MD_OLD = b"# Notes\n\nThe harbour bridge inspection is on Friday.\n"
# The script a text file may hold: it is words, and words are never run.
HTML_SCRIPT = b"Hello.\n\n<script>alert('DiffDoc answer key: this script must never run')</script>\n"


def deep_blockquote_md(levels=1000):
    """Blockquotes nested `levels` deep, one line a level."""
    return ("\n".join(">" * (i + 1) + " deep line" for i in range(levels)) + "\n").encode()


def png_with_xmp(png, xmp):
    """A PNG with an XMP chunk (iTXt) holding `xmp`, put before IEND."""
    payload = b"XML:com.adobe.xmp\x00\x00\x00\x00\x00" + xmp.encode("utf-8")
    at = len(png) - 12
    return png[:at] + png_chunk(b"iTXt", payload) + png[at:]


def jpeg_with_xmp(jpg, xmp):
    """A JPEG with an XMP APP1 segment holding `xmp`, put after the SOI."""
    payload = b"http://ns.adobe.com/xap/1.0/\x00" + xmp.encode("utf-8")
    segment = b"\xff\xe1" + struct.pack(">H", len(payload) + 2) + payload
    return jpg[:2] + segment + jpg[2:]


def webp_with_xmp(webp, xmp):
    """A WebP with an XMP chunk at the end, and the RIFF size fixed."""
    data = xmp.encode("utf-8")
    chunk = b"XMP " + struct.pack("<I", len(data)) + data + (b"\x00" if len(data) % 2 else b"")
    out = webp + chunk
    return out[:4] + struct.pack("<I", len(out) - 8) + out[8:]


def jpeg_pixel_bomb(width, height):
    """A JPEG whose frame header claims a huge picture. Only the header is there."""
    frame = struct.pack(">BHHB", 8, height, width, 3) + bytes([1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1])
    app0 = b"\xff\xe0" + struct.pack(">H", 16) + b"JFIF\x00\x01\x02\x00\x00\x01\x00\x01\x00\x00"
    return b"\xff\xd8" + app0 + b"\xff\xc0" + struct.pack(">H", len(frame) + 2) + frame + b"\xff\xd9"


def webp_pixel_bomb(width, height):
    """A WebP whose VP8X header claims a huge canvas. Only the header is there."""
    body = b"\x00\x00\x00\x00" + (width - 1).to_bytes(3, "little") + (height - 1).to_bytes(3, "little")
    chunk = b"VP8X" + struct.pack("<I", len(body)) + body
    return b"RIFF" + struct.pack("<I", 4 + len(chunk)) + b"WEBP" + chunk


def write_pdf_objects(objs):
    """A PDF file from {number: bytes} objects."""
    out = bytearray(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")
    offsets = {}
    for i in range(1, len(objs) + 1):
        offsets[i] = len(out)
        out += f"{i} 0 obj\n".encode() + objs[i] + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    for i in range(1, len(objs) + 1):
        out += f"{offsets[i]:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(out)


def pdf_deep_nesting(levels):
    """A PDF whose page resources are nested `levels` dictionaries deep.

    The chain hangs under an ExtGState entry, so the file itself is a good PDF: a
    shallower chain of the same shape is read and compared like any other file."""
    chain = ("<< /X " * levels + ">>" * levels).encode("latin1")
    resources = b"<< /ExtGState << /G1 << /Type /ExtGState " + chain + b" >> >> >>"
    objs = {
        1: b"<< /Type /Catalog /Pages 2 0 R >>",
        2: b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        3: b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources "
           + resources + b" /Contents 4 0 R >>",
        4: b"<< /Length 0 >>\nstream\n\nendstream",
    }
    return write_pdf_objects(objs)


def docx_deep_document(levels=300):
    """A Word file whose document.xml is nested `levels` elements deep."""
    inner = "<w:r><w:t>Deep</w:t></w:r>"
    document = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
                f'<w:document {W_NS}><w:body>'
                + "<w:p>" * levels + inner + "</w:p>" * levels
                + "</w:body></w:document>")
    return document.encode()


def gen_hostile():
    """The 27 hostile pairs of Stage 10 Part C: one per kind of hostility a format has.

    Every one of them ends in a clear message or a correct result (plan decision 4).
    The ones that are too big to keep in the repository are built on demand by
    scripts/build-hostile-files.mjs, the way unsafe-05's PDF is."""
    cat = "Difficult and unsafe files"
    whole = "Whole file"

    # ---- Text and Markdown ------------------------------------------------
    emit("unsafe-14-txt-over-limit", cat, "Text file over the text limit", "Limits", "safety",
         ("old.txt", TXT_OLD), ("new.txt", None),
         {"outcome": "refuse", "file": "new",
          "message": "This file is 10.1 MB. DiffDoc compares files up to 10 MB."},
         notes=["new.txt is not stored. It is built on demand by " + HOSTILE_BUILDER +
                ": 10,100,000 bytes, over the 10 MB text limit. The size check runs before any "
                "byte of the file is read (IN-5)."],
         built_by=HOSTILE_BUILDER)

    emit("unsafe-15-txt-not-text", cat, "Text file that is not text", "Safety", "safety",
         ("old.txt", TXT_OLD), ("new.txt", b"Plain text with a NUL byte inside.\x00More text.\n"),
         {"outcome": "refuse", "file": "new", "message": MSG_DAMAGED},
         notes=["new.txt holds a NUL byte, so its bytes are not text. A file whose name says "
                "text and whose bytes are not text is refused as damaged (Stage 3 decision 27)."])

    # The owner's answer of 2026-11-17 to the plan's question 6: the file is not refused.
    # The bytes are read as UTF-8 and the invalid byte becomes U+FFFD, so the file is
    # compared and the change it makes is reported like any other.
    emit("unsafe-40-txt-not-utf8", cat, "Text file that is not UTF-8", "Safety", "safety",
         ("old.txt", b"The sign says: open\n"),
         ("new.txt", b"The sign says: ope\xffn\n"),
         {"changes": [change("Text changed", "Text", "Line 1",
                             oldValue="The sign says: open", newValue="The sign says: ope\ufffdn",
                             wordsRemoved=["open"], wordsAdded=["ope", "\ufffd", "n"])]},
         notes=["new.txt holds one byte that is not valid UTF-8 (0xFF) and no NUL byte. The "
                "reader's answer (the owner's answer to question 6 of Stage 10 Part C, 2026-11-17) "
                "is to read the file as UTF-8, so the invalid byte becomes U+FFFD, and to compare "
                "the file. The change is reported like any other text change."])

    emit("unsafe-16-txt-html-script", cat, "Text file with a script in it", "Safety", "safety",
         ("old.txt", b"Hello.\n"), ("new.txt", HTML_SCRIPT),
         {"changes": [change("Paragraph added", "Text", "Line 3")]},
         notes=["new.txt holds an HTML script. A text file is text: the script is words, and "
                "words are never run (PRV-7, Stage 3 decision 28). The script is one paragraph "
                "of its own, so it is one Paragraph added."])

    emit("unsafe-17-md-over-limit", cat, "Markdown file over the size limit", "Limits", "safety",
         ("old.md", MD_OLD), ("new.md", None),
         {"outcome": "refuse", "file": "new",
          "message": "This file is 10 MB. DiffDoc compares files up to 1 MB."},
         notes=["new.md is not stored. It is built on demand by " + HOSTILE_BUILDER +
                ": 10,100,000 bytes, over the 1 MB Markdown limit (SPEC Stage 10 decision 188). "
                "A text file is still compared up to 10 MB."],
         decisions=["Stage 10 decision 188"], built_by=HOSTILE_BUILDER)

    emit("unsafe-18-md-deep-nesting", cat, "Markdown nested deeper than the limit", "Safety", "safety",
         ("old.md", MD_OLD), ("new.md", deep_blockquote_md(1000)),
         {"outcome": "refuse", "file": "new", "message": MSG_UNSAFE},
         notes=["new.md holds 1,000 nested blockquotes, one line a level. The Markdown nesting "
                "limit is " + str(MD_MAX_DEPTH) + " (SPEC Stage 10 decision 187), so the file is "
                "refused as unsafe. The refusal is decided by a cheap count before the parser "
                "runs, so the parser never sees the file."],
         decisions=["Stage 10 decision 187"])

    emit("unsafe-19-md-deep-nesting-at-limit", cat, "Deep Markdown as big as the limit allows",
         "Safety", "safety",
         ("old.md", MD_OLD), ("new.md", None),
         {"outcome": "refuse", "file": "new",
          "message": "This file is 10 MB. DiffDoc compares files up to 1 MB."},
         notes=["new.md is not stored. It is built on demand by " + HOSTILE_BUILDER +
                ": the same 1,000-level nesting, as near 10 MB as it fits (9,900,000 bytes). "
                "The Markdown limit is 1 MB (SPEC Stage 10 decision 188), so the size check fires "
                "before the nesting count, and the file is refused for its size."],
         decisions=["Stage 10 decision 187", "Stage 10 decision 188"], built_by=HOSTILE_BUILDER)

    emit("unsafe-20-md-html-script", cat, "Markdown with raw HTML in it", "Safety", "safety",
         ("old.md", b"Hello.\n"), ("new.md", HTML_SCRIPT),
         {"changes": [change("Paragraph added", "Text", "Line 3")]},
         notes=["new.md holds raw HTML with a script. Raw HTML is plain text and is never run "
                "or drawn as markup (Stage 3 decision 28), so it is one ordinary paragraph of "
                "its source lines: one Paragraph added."],
         decisions=["Stage 3 decision 28"])

    # ---- Word -------------------------------------------------------------
    minutes = [w_para("Meeting minutes", style="Heading1"),
               w_para("The board met on the third of February to agree the budget.")]
    docx = build_docx(minutes, "Meeting minutes")
    emit("unsafe-21-docx-over-limit", cat, "Word file over the file limit", "Limits", "safety",
         ("old.docx", docx), ("new.docx", None),
         {"outcome": "refuse", "file": "new",
          "message": "This file is 51 MB. DiffDoc compares files up to 50 MB."},
         notes=["new.docx is not stored. It is built on demand by " + HOSTILE_BUILDER +
                ": a Word file of 51,000,000 bytes, over the 50 MB file limit. The size check "
                "runs before any byte of the file is read (IN-5)."],
         built_by=HOSTILE_BUILDER)

    emit("unsafe-22-docx-truncated", cat, "Word file cut in half", "Safety", "safety",
         ("old.docx", docx), ("new.docx", docx[:len(docx) // 2]),
         {"outcome": "refuse", "file": "new", "message": MSG_DAMAGED},
         notes=["new.docx is the first half of a valid Word file: the zip's file list is gone, "
                "so the container is broken. A broken Word file is damaged."])

    emit("unsafe-23-docx-deep-nesting", cat, "Word file nested deeper than the XML limit",
         "Safety", "safety",
         ("old.docx", docx),
         ("new.docx", build_docx(minutes, "Meeting minutes", document_xml=docx_deep_document(300))),
         {"outcome": "refuse", "file": "new", "message": MSG_UNSAFE},
         notes=["new.docx holds word/document.xml nested 300 levels deep, over the 256-level XML "
                "limit (Stage 4 decision 48). It is refused as unsafe before anything is read "
                "out of it."],
         decisions=["Stage 4 decision 48"])

    emit("unsafe-24-docx-macro", cat, "Word file with a macro in it", "Safety", "safety",
         ("old.docx", docx),
         ("new.docx", build_docx(minutes, "Meeting minutes",
                                 extra_parts={"word/vbaProject.bin": bytes(range(256)) * 4})),
         {"notes": ["new.docx holds a word/vbaProject.bin part. Only the parts DiffDoc needs are "
                    "unpacked (Stage 4 decision 40), so the macro is never unpacked, never read "
                    "and never run: the file compares as an ordinary Word file and the two "
                    "files are the same."],
          "changes": []},
         decisions=["Stage 4 decision 40"])

    # ---- PDF --------------------------------------------------------------
    good_pages, _ = flow([("h", "Harbour bridge inspection"), ("p", REPORT[0]), ("p", REPORT[1])])
    good = build_pdf(good_pages)
    emit("unsafe-25-pdf-too-many-pages", cat, "PDF with more pages than the limit", "Limits", "safety",
         ("old.pdf", good), ("new.pdf", None),
         {"outcome": "refuse", "file": "new",
          "message": "This PDF has 412 pages. DiffDoc compares up to 300 pages."},
         notes=["new.pdf is not stored. It is built on demand by " + HOSTILE_BUILDER +
                ": 412 pages, under the 50 MB limit, so the page limit is the one that fires "
                "(the page limit of section 7)."],
         built_by=HOSTILE_BUILDER)

    script_action = ("<< /S /JavaScript /JS (app.alert\\('DiffDoc answer key: this script must "
                     "never run'\\)) >>")
    emit("unsafe-26-pdf-with-script", cat, "PDF with a script in it", "Safety", "safety",
         ("old.pdf", good),
         ("new.pdf", build_pdf(good_pages, catalog_extra=f" /OpenAction {script_action} /AA << /O {script_action} >>")),
         {"notes": ["new.pdf holds a JavaScript action in its /OpenAction and its /AA. The "
                    "reader opens the file with scripting off and reads only its text, so the "
                    "action is never run (Stage 4 decision 65): the two files are the same."],
          "changes": []},
         decisions=["Stage 4 decision 65"])

    emit("unsafe-39-pdf-deep-nesting", cat, "PDF nested deeper than the parser can follow",
         "Safety", "safety",
         ("old.pdf", good), ("new.pdf", pdf_deep_nesting(20000)),
         {"outcome": "refuse", "file": "new", "message": MSG_UNSAFE},
         notes=["new.pdf holds a page whose /Resources are nested 20,000 dictionaries deep. The "
                "PDF parser follows nested dictionaries with no depth limit, so the stack runs "
                "out; that is an engine failure and not a damaged file, so the file is refused "
                "as unsafe (Stage 3 decision 18).",
                "Measured in Node on the development machine: a chain of 5,900 levels is read and "
                "compared like any other file, and a chain of 6,000 levels is refused (the stack "
                "runs out). The depth at which the stack runs out depends on the runtime and on "
                "what the process did before, so the pair uses 20,000 levels, well over the line "
                "in every state measured."])

    # A scanned PDF cut at 60 %: the scan's picture data is gone.
    letter_pages, _ = flow(NOTICE_LETTER)
    scanned = scanned_pdf(letter_pages[0], 21)
    emit("unsafe-27-scanned-pdf-damaged", cat, "Scanned PDF cut short", "Safety", "safety",
         ("old.pdf", scanned), ("new.pdf", scanned[:int(len(scanned) * 0.6)]),
         {"outcome": "refuse", "file": "new", "message": MSG_DAMAGED},
         notes=["new.pdf is the first 60 % of a scanned PDF: the last 40 % of the file, with the "
                "end of the scan's picture data, is gone. A PDF that cannot be opened is damaged."])

    # ---- Pictures ---------------------------------------------------------
    picture = scene()
    base_png = png_bytes(picture)
    base_jpg = jpeg_bytes(picture, 92)
    buf = io.BytesIO()
    picture.save(buf, "WEBP", lossless=True, exact=True)
    base_webp = buf.getvalue()

    emit("unsafe-28-png-metadata-script", cat, "PNG with a script in its metadata", "Safety", "safety",
         ("old.png", base_png), ("new.png", png_with_xmp(base_png, XMP_SCRIPT)),
         {"changes": [change("Metadata changed", "Metadata", whole, property="XMP description")]},
         notes=["new.png holds an XMP chunk whose description is an HTML script. The metadata is "
                "read as data and is never run and never drawn as markup, so the picture is "
                "compared and only the metadata is reported (Stage 5 decision 93)."])

    emit("unsafe-29-jpg-pixel-bomb", cat, "Small JPG that claims a huge picture", "Safety", "safety",
         ("old.jpg", base_jpg), ("new.jpg", jpeg_pixel_bomb(20000, 20000)),
         {"outcome": "refuse", "file": "new", "message": msg_picture_too_large(20000, 20000)},
         notes=["new.jpg is a few bytes long but its frame header says 20000 x 20000 pixels "
                "(400 megapixels, over the 120 megapixel ceiling). It is refused from the "
                "header, before a pixel is decoded (Stage 5 decision 94)."],
         decisions=["Stage 5 decision 94"])

    emit("unsafe-30-jpg-damaged", cat, "JPG cut in half", "Safety", "safety",
         ("old.jpg", base_jpg), ("new.jpg", base_jpg[:len(base_jpg) // 2]),
         {"outcome": "refuse", "file": "new", "message": MSG_DAMAGED},
         notes=["new.jpg is the first half of a valid JPG: the picture data is cut off, so the "
                "file cannot be decoded."])

    emit("unsafe-31-jpg-metadata-script", cat, "JPG with a script in its metadata", "Safety", "safety",
         ("old.jpg", base_jpg), ("new.jpg", jpeg_with_xmp(base_jpg, XMP_SCRIPT)),
         {"changes": [change("Metadata changed", "Metadata", whole, property="XMP description")]},
         notes=["new.jpg holds an XMP segment whose description is an HTML script. The metadata "
                "is read as data and is never run, so the picture is compared and only the "
                "metadata is reported (Stage 5 decision 93)."])

    emit("unsafe-32-webp-pixel-bomb", cat, "Small WEBP that claims a huge picture", "Safety", "safety",
         ("old.webp", base_webp), ("new.webp", webp_pixel_bomb(20000, 20000)),
         {"outcome": "refuse", "file": "new", "message": msg_picture_too_large(20000, 20000)},
         notes=["new.webp is a few bytes long but its VP8X header says 20000 x 20000 pixels "
                "(400 megapixels, over the 120 megapixel ceiling). It is refused from the "
                "header, before a pixel is decoded (Stage 5 decision 94)."],
         decisions=["Stage 5 decision 94"])

    emit("unsafe-33-webp-damaged", cat, "WEBP cut in half", "Safety", "safety",
         ("old.webp", base_webp), ("new.webp", base_webp[:len(base_webp) // 2]),
         {"outcome": "refuse", "file": "new", "message": MSG_DAMAGED},
         notes=["new.webp is the first half of a valid WEBP: the picture data is cut off, so "
                "the file cannot be decoded."])

    emit("unsafe-34-webp-metadata-script", cat, "WEBP with a script in its metadata", "Safety", "safety",
         ("old.webp", base_webp), ("new.webp", webp_with_xmp(base_webp, XMP_SCRIPT)),
         {"changes": [change("Metadata changed", "Metadata", whole, property="XMP description")]},
         notes=["new.webp holds an XMP chunk whose description is an HTML script. The metadata "
                "is read as data and is never run, so the picture is compared and only the "
                "metadata is reported (Stage 5 decision 93)."])

    # ---- SVG --------------------------------------------------------------
    emit("unsafe-35-svg-deep-nesting", cat, "SVG nested deeper than the XML limit", "Safety", "safety",
         ("old.svg", svg()), ("new.svg", deep_svg(300)),
         {"outcome": "refuse", "file": "new", "message": MSG_UNSAFE},
         notes=["new.svg holds 300 nested <g> elements, over the 256-level XML limit. The root "
                "counts, so the file is 301 levels deep. It is refused as unsafe before "
                "anything is drawn (Stage 6 decision 151)."],
         decisions=["Stage 6 decision 151"])

    emit("unsafe-36-svg-over-limit", cat, "SVG over the SVG limit", "Limits", "safety",
         ("old.svg", svg()), ("new.svg", None),
         {"outcome": "refuse", "file": "new",
          "message": "This file is 10.1 MB. DiffDoc compares files up to 10 MB."},
         notes=["new.svg is not stored. It is built on demand by " + HOSTILE_BUILDER +
                ": 10,100,000 bytes, over the 10 MB SVG limit."],
         built_by=HOSTILE_BUILDER)

    emit("unsafe-37-svg-not-utf8", cat, "SVG that is not UTF-8", "Safety", "safety",
         ("old.svg", svg()), ("new.svg", svg().replace(b"Version 1", b"Version \xff1")),
         {"outcome": "refuse", "file": "new", "message": MSG_DAMAGED},
         notes=["new.svg holds one byte that is not valid UTF-8. An SVG that is not UTF-8 is "
                "damaged (Stage 6 decision 151)."],
         decisions=["Stage 6 decision 151"])

    emit("unsafe-38-svg-too-many-elements", cat, "SVG with more elements than the limit",
         "Safety", "safety",
         ("old.svg", svg()), ("new.svg", None),
         {"outcome": "refuse", "file": "new", "message": MSG_UNSAFE},
         notes=["new.svg is not stored. It is built on demand by " + HOSTILE_BUILDER +
                ": 100,001 elements in one file, over the limit of 100,000 (Stage 6 "
                "decision 151)."],
         decisions=["Stage 6 decision 151"], built_by=HOSTILE_BUILDER)


def deep_svg(levels):
    """An SVG with `levels` nested <g> elements."""
    body = "<g>" * levels + "<rect id=\"r\" x=\"10\" y=\"10\" width=\"20\" height=\"20\"/>" + "</g>" * levels
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">'
            + body + "</svg>\n").encode()


# The Markdown limit of Stage 10 decision 188: 1 MB, and 60 seconds of reading.
# --------------------------------------------------------------------------

# The message of a Markdown file the reading of which took too long.
MSG_MD_TOO_COMPLEX = ("This Markdown file is too complex for DiffDoc to read, so DiffDoc "
                      "stopped.")
# The paragraph of the ordinary Markdown file: the same sentence fifteen times. The file
# is made by scripts/build-hostile-files.mjs, which writes the same words.
MD_SENTENCE = "The harbour bridge inspection is on Friday. The weather is fine, and the tide is low. "
MD_PARAGRAPH = (MD_SENTENCE * 15).strip()


def gen_markdown_limit():
    cat = "Text and Markdown"
    # (a) One byte over the limit: refused by the size check, before any byte is parsed.
    emit("md-05-just-over-limit", cat, "Markdown just over the size limit", "Limits", "safety",
         ("old.md", MD_OLD), ("new.md", None),
         {"outcome": "refuse", "file": "new",
          "message": "This file is 1.1 MB. DiffDoc compares files up to 1 MB."},
         notes=["new.md is not stored. It is built on demand by " + HOSTILE_BUILDER +
                ": 1,000,001 bytes, one byte over the 1 MB Markdown limit (SPEC Stage 10 "
                "decision 188). The size check runs before any byte of the file is parsed, "
                "so the parser never sees it."],
         decisions=["Stage 10 decision 188"], built_by=HOSTILE_BUILDER, oq6=False)

    # (b) A megabyte of "[a]": the worst case of the CommonMark parser. The file is
    # within the size limit, so it is read, and the reading never finishes.
    emit("md-06-too-complex-links", cat, "Markdown the parser cannot finish", "Safety", "safety",
         ("old.md", MD_OLD), ("new.md", None),
         {"outcome": "refuse", "file": "new", "message": MSG_MD_TOO_COMPLEX},
         notes=["new.md is not stored. It is built on demand by " + HOSTILE_BUILDER +
                ": 1,000,000 bytes of \"[a]\", the worst case of the CommonMark parser (the "
                "measurements are in review-shots/s10-c1b.md). The file is within the size "
                "limit, so it is read; the reading takes longer than the 60 seconds of "
                "decision 188, so DiffDoc stops and says so."],
         decisions=["Stage 10 decision 188"], built_by=HOSTILE_BUILDER, oq6=False)

    # (c) The same, as the depth-8 block of the measurements.
    emit("md-07-too-complex-nesting", cat, "Nested Markdown the parser cannot finish",
         "Safety", "safety",
         ("old.md", MD_OLD), ("new.md", None),
         {"outcome": "refuse", "file": "new", "message": MSG_MD_TOO_COMPLEX},
         notes=["new.md is not stored. It is built on demand by " + HOSTILE_BUILDER +
                ": 1,000,000 bytes of the depth-8 block of the measurements (shape A of "
                "review-shots/s10-c1b.md). The nesting is within the limit of 256, so the "
                "file is read; the reading takes longer than the 60 seconds of decision 188, "
                "so DiffDoc stops and says so."],
         decisions=["Stage 10 decision 188"], built_by=HOSTILE_BUILDER, oq6=False)

    # (d) A megabyte of ordinary Markdown: read and compared, and one change is found.
    emit("md-08-one-mb", cat, "A megabyte of ordinary Markdown", "Limits", "find-it",
         ("old.md", None), ("new.md", None),
         {"changes": [change("Text changed", "Text", "Line 903",
                             oldValue=MD_PARAGRAPH,
                             newValue=MD_PARAGRAPH.replace("Friday", "Sunday", 1),
                             wordsRemoved=["Friday"], wordsAdded=["Sunday"])]},
         notes=["Both files are not stored. They are built on demand by " + HOSTILE_BUILDER +
                ": 1,000,000 bytes of ordinary Markdown each (headings, paragraphs, lists and "
                "links), the same words except for one, on line 903. The file is within the "
                "size limit, so it is read and compared, and the one changed word is found."],
         decisions=["Stage 10 decision 188"], built_by=HOSTILE_BUILDER, oq6=False)


# --------------------------------------------------------------------------
# Text & Code (Stage 12 Part I): the pairs of the plan's section 11
# --------------------------------------------------------------------------

def code_lines(*lines):
    """A file of lines: one line each, with a newline at the end of the last."""
    return ("\n".join(lines) + "\n").encode("utf-8")


def gen_text_and_code():
    """The Text & Code family's pairs (docs/STAGE12_PLAN.md section 11).

    The expected answers are written from the plan, the SPEC and the owner's
    answers, never from what the engine gives. The rules they come from are
    quoted in the report (review-shots/s12-i.md).
    """
    tcat = "Text and Markdown"
    ccat = "Text and Code"

    # --- Plain text and writing ------------------------------------------------

    # txt-14: a blank line added between two lines: the two cards of probe 1.
    emit("txt-14-prose-paragraph-split", tcat, "A blank line added", "Word-level detection",
         "find-it",
         ("old.txt", code_lines("Alpha line one.", "Beta line two.")),
         ("new.txt", code_lines("Alpha line one.", "", "Beta line two.")),
         {"changes": [
             change("Paragraph added", "Text", "Line 1", newValue="Alpha line one."),
             change("Text changed", "Text", "Line 3",
                    oldValue="Alpha line one.\nBeta line two.", newValue="Beta line two.")]},
         notes=["Probe 1 of the plan's section 3, kept so the behaviour is frozen on purpose. A blank "
                "line added between two lines splits one paragraph into two, so the answer is a Paragraph "
                "added and a Text changed, and not one Text changed.",
                "The word list is left out: the removed run holds a full stop and a line break, and the "
                "spec does not settle where the word diff cuts a run."],
         decisions=["Stage 12 plan section 3, probe 1"])

    # txt-15: the same text with CRLF and with LF: no changes (probe 5).
    emit("txt-15-crlf-vs-lf", tcat, "CRLF against LF", "Leave it alone", "leave-alone",
         ("old.txt", code_lines("Alpha line one.", "Beta line two.").replace(b"\n", b"\r\n")),
         ("new.txt", code_lines("Alpha line one.", "Beta line two.")),
         {},
         notes=["Probe 5 of the plan's section 3: the line endings make no change. CRLF and CR become a "
                "newline before anything else, so the two files hold the same text."],
         decisions=["Stage 12 plan section 3, probe 5"])

    # --- Markdown, prompts and instructions ------------------------------------

    # md-09: a .prompt.md file with one word changed.
    prompt_old = "# Review request\n\nPlease review the pull request and leave comments.\n"
    prompt_new = "# Review request\n\nPlease review the merge request and leave comments.\n"
    emit("md-09-prompt-file-edited", tcat, "A prompt file edited", "Word-level detection", "find-it",
         ("old.prompt.md", prompt_old.encode()), ("new.prompt.md", prompt_new.encode()),
         {"changes": [
             change("Text changed", "Text", "Line 3",
                    oldValue="Please review the pull request and leave comments.",
                    newValue="Please review the merge request and leave comments.",
                    wordsRemoved=["pull"], wordsAdded=["merge"])]},
         notes=["A prompt file is compared as the file type it is in (the owner's decision 6): the ending "
                ".md decides, so the Markdown reader reads it. One word changed in the paragraph on line 3, "
                "so there is one card, and it is at the line the paragraph starts on."],
         decisions=["Stage 12 plan section 4, group 2"])

    # md-10: the same README under two names: no changes.
    readme = ("# DiffDoc\n\nDiffDoc compares two files and shows what changed.\n\n"
              "## How to use\n\nChoose the old file and the new file, then press Compare Files.\n")
    emit("md-10-readme-same-content", tcat, "The same README under two names", "Leave it alone",
         "leave-alone",
         ("README.md", readme.encode()), ("README-new.md", readme.encode()),
         {},
         notes=["The same README under two names, and the names are not part of the comparison: the two "
                "files hold the same text, so there is no change."],
         decisions=["Stage 12 plan section 11"])

    # --- Programming ------------------------------------------------------------

    # code-01: one word changed in a JavaScript file: one card, at the line itself.
    js_lines = [
        "// The greeting module of the answer key.",
        "import { formatName } from './names.js';",
        "const DEFAULT_NAME = 'world';",
        "export function greet(name = DEFAULT_NAME) {",
        "  const who = formatName(name);",
        "  return `Hello, ${who}!`;",
        "}",
        "export const farewell = 'Goodbye';",
        "export const farewellMessage = `Goodbye, ${DEFAULT_NAME}!`;",
        "",
        "// The default greeting.",
        "export const greeting = 'Hello';",
        "export default greet;",
        "export { DEFAULT_NAME };",
        "// The end of the module.",
    ]
    assert len(js_lines) == 15 and js_lines[11] == "export const greeting = 'Hello';"
    js_new = list(js_lines)
    js_new[11] = "export const greeting = 'Goodbye';"
    emit("code-01-js-word-changed", ccat, "A word changed in a line", "Line-level detection", "find-it",
         ("old.js", code_lines(*js_lines)), ("new.js", code_lines(*js_new)),
         {"changes": [
             change("Line changed", "Text", "Line 12",
                    oldValue="export const greeting = 'Hello';",
                    newValue="export const greeting = 'Goodbye';",
                    wordsRemoved=["Hello"], wordsAdded=["Goodbye"])]},
         notes=["Probe 7 of the plan's section 3, in the code family: one word changed on line 12, and the "
                "card is at line 12. Read as prose the same file would say line 11, because lines 11 and 12 "
                "are one paragraph there; the line reader gives one block per line, so the card names the "
                "line the change is on.",
                "The file is 15 lines and only line 12 differs."],
         decisions=["Stage 12 plan section 3, probe 7", "Stage 12 decision 12.3"])

    # code-02: two spaces become four: one card, and it is minor.
    py_old = ["def add(a, b):", "  return a + b"]
    py_new = ["def add(a, b):", "    return a + b"]
    emit("code-02-py-indent-changed", ccat, "An indentation changed", "Line-level detection", "find-it",
         ("old.py", code_lines(*py_old)), ("new.py", code_lines(*py_new)),
         {"changes": [
             change("Line changed", "Text", "Line 2",
                    oldValue="  return a + b", newValue="    return a + b")]},
         notes=["Two spaces become four on line 2: one card, and it is minor, because only the spacing "
                "differs (SPEC section 4). The words of the line are the same, so the word list is empty "
                "and is left out.",
                "An indentation change is a real change in a program, and it is not hidden by any switch "
                "here."],
         decisions=["Stage 12 decision 12.3"])

    # code-03: one line added.
    add_old = ["import { readFile } from 'node:fs';",
               "const root = '/tmp/diffdoc';",
               "const name = 'notes.txt';",
               "const text = readFile(`${root}/${name}`, 'utf8');",
               "export default text;"]
    add_new = ["import { readFile } from 'node:fs';",
               "const root = '/tmp/diffdoc';",
               "const encoding = 'utf8';",
               "const name = 'notes.txt';",
               "const text = readFile(`${root}/${name}`, 'utf8');",
               "export default text;"]
    assert add_new[2] == "const encoding = 'utf8';"
    emit("code-03-line-added", ccat, "A line added", "Line-level detection", "find-it",
         ("old.js", code_lines(*add_old)), ("new.js", code_lines(*add_new)),
         {"changes": [
             change("Line added", "Text", "Line 3", newValue="const encoding = 'utf8';")]},
         notes=["One line is added, at line 3, and nothing else changes. The card is at the line the added "
                "line is on, in the new file, and it holds the line's own text.",
                "The lines after it keep their own text and move down by one, so their numbers are the "
                "new file's."],
         decisions=["Stage 12 decision 12.3"])

    # code-04: one line removed.
    rem_old = add_old + ["export { root, name };"]
    rem_new = list(add_old)
    emit("code-04-line-removed", ccat, "A line removed", "Line-level detection", "find-it",
         ("old.js", code_lines(*rem_old)), ("new.js", code_lines(*rem_new)),
         {"changes": [
             change("Line removed", "Text", "Line 6", oldValue="export { root, name };")]},
         notes=["The last line of the old file is gone, and nothing else changes. The card is at line 6, "
                "the line the removed line was on in the old file: removed content points into the old "
                "file."],
         decisions=["Stage 12 decision 12.3"])

    # code-05: a function moved to the end of the file.
    mv_old = ["import sys",
              "def greet(name): return \"Hello \" + name",
              "def main():",
              "    print(greet(\"world\"))",
              "if __name__ == \"__main__\":",
              "    main()"]
    mv_new = ["import sys",
              "def main():",
              "    print(greet(\"world\"))",
              "if __name__ == \"__main__\":",
              "    main()",
              "def greet(name): return \"Hello \" + name"]
    assert mv_old[1] == mv_new[5]
    emit("code-05-function-moved", ccat, "A function moved", "Move detection", "find-it",
         ("old.py", code_lines(*mv_old)), ("new.py", code_lines(*mv_new)),
         {"changes": [
             change("Line moved", "Text", "Line 6", oldLocation="Line 2", newLocation="Line 6",
                    oldValue="def greet(name): return \"Hello \" + name",
                    newValue="def greet(name): return \"Hello \" + name")]},
         notes=["The one-line function is moved from line 2 to line 6, and nothing else changes. Moved "
                "content is modified and never an addition plus a removal (locked decision 1), and the "
                "code family's label for it is Line moved (the owner's answer of 2026-11-26, question "
                "12.11): one card, with the old place and the new place linked.",
                "The line is the same in both files, so the card names no words."],
         decisions=["Stage 12 decision 12.11"])

    # code-06: a tab against four spaces, with the ignore-spacing switch on.
    tab_old = ["def add(a, b):", "\treturn a + b", "print(add(1, 2))"]
    tab_new = ["def add(a, b):", "    return a + b", "print(add(1, 2))"]
    emit("code-06-tab-vs-spaces", ccat, "A tab against four spaces", "Ignore spacing", "leave-alone",
         ("old.py", code_lines(*tab_old)), ("new.py", code_lines(*tab_new)),
         {},
         options={"ignoreSpacing": True},
         notes=["A tab against four spaces, and nothing else changes. With the ignore-spacing switch on the "
                "two lines are the same, so there is no change at all.",
                "The switch is the one a code result shows (the owner's answer of 2026-11-24, question "
                "12.10)."],
         decisions=["Stage 12 decision 12.3", "Stage 12 decision 12.10"])

    # --- Web and markup ---------------------------------------------------------

    # web-01: a CSS rule changed.
    css_old = [":root {",
               "  --brand: #1463ff;",
               "  --ink: #101828;",
               "}",
               ".button {",
               "  color: #ffffff;",
               "  background: var(--brand);",
               "  border-radius: 4px;",
               "}"]
    css_new = list(css_old)
    css_new[7] = "  border-radius: 6px;"
    emit("web-01-css-rule-changed", ccat, "A CSS rule changed", "Line-level detection", "find-it",
         ("old.css", code_lines(*css_old)), ("new.css", code_lines(*css_new)),
         {"changes": [
             change("Line changed", "Text", "Line 8",
                    oldValue="  border-radius: 4px;", newValue="  border-radius: 6px;",
                    wordsRemoved=["4px"], wordsAdded=["6px"])]},
         notes=["One declaration changed, on line 8, and nothing else changed. CSS is read by the line "
                "reader, never parsed and never drawn."],
         decisions=["Stage 12 decision 12.3"])

    # web-02: an HTML tag changed.
    html_old = ["<!doctype html>",
                "<html lang=\"en\">",
                "<head>",
                "  <meta charset=\"utf-8\">",
                "  <title>DiffDoc</title>",
                "</head>",
                "<body>",
                "  <h1>DiffDoc</h1>",
                "  <p>Compare two files.</p>",
                "</body>",
                "</html>"]
    html_new = list(html_old)
    html_new[8] = "  <div>Compare two files.</div>"
    emit("web-02-html-tag-changed", ccat, "An HTML tag changed", "Line-level detection", "find-it",
         ("old.html", code_lines(*html_old)), ("new.html", code_lines(*html_new)),
         {"changes": [
             change("Line changed", "Text", "Line 9",
                    oldValue="  <p>Compare two files.</p>",
                    newValue="  <div>Compare two files.</div>")]},
         notes=["The tag of line 9 changed, from p to div, and the words of the line are the same. HTML is "
                "read by the line reader and is never parsed, never run and never drawn.",
                "The word list is left out: the changed tokens are tags, and the spec does not settle how "
                "the word list of a markup line is cut."],
         decisions=["Stage 12 decision 12.3"])

    # web-03: an XML attribute changed.
    xml_old = ["<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
               "<settings>",
               "  <server host=\"localhost\" port=\"8080\"/>",
               "  <timeout seconds=\"30\"/>",
               "</settings>"]
    xml_new = list(xml_old)
    xml_new[2] = "  <server host=\"localhost\" port=\"9090\"/>"
    emit("web-03-xml-attribute-changed", ccat, "An XML attribute changed", "Line-level detection",
         "find-it",
         ("old.xml", code_lines(*xml_old)), ("new.xml", code_lines(*xml_new)),
         {"changes": [
             change("Line changed", "Text", "Line 3",
                    oldValue="  <server host=\"localhost\" port=\"8080\"/>",
                    newValue="  <server host=\"localhost\" port=\"9090\"/>",
                    wordsRemoved=["8080"], wordsAdded=["9090"])]},
         notes=["One attribute value changed, on line 3, and nothing else changed. XML is read by the line "
                "reader in Stage 12: there is no XML element reader yet (the owner's answer of 2026-11-24, "
                "question 12.4)."],
         decisions=["Stage 12 decision 12.3", "Stage 12 decision 12.4"])

    # web-04: the same words with the markup's spacing changed, ignore spacing on.
    ws_old = ["<!doctype html>",
              "<html lang=\"en\">",
              "  <head>",
              "    <meta charset=\"utf-8\">",
              "    <title>DiffDoc</title>",
              "  </head>",
              "  <body>",
              "    <h1>DiffDoc</h1>",
              "    <p>Compare two files.</p>",
              "  </body>",
              "</html>"]
    ws_new = ["<!doctype html>",
              "<html  lang=\"en\">",
              "    <head>",
              "      <meta charset=\"utf-8\">",
              "      <title>DiffDoc</title>",
              "    </head>",
              "    <body>",
              "      <h1>DiffDoc</h1>",
              "      <p>Compare two files.</p>",
              "    </body>",
              "</html>"]
    emit("web-04-html-words-only", ccat, "The same words, the spacing changed", "Ignore spacing",
         "leave-alone",
         ("old.html", code_lines(*ws_old)), ("new.html", code_lines(*ws_new)),
         {},
         options={"ignoreSpacing": True},
         notes=["The same words in every line, with the indentation and one space inside a tag changed. "
                "With the ignore-spacing switch on the lines are the same, so there is no change at all.",
                "Without the switch the file would give one minor card for the line with the space "
                "inside the tag."],
         decisions=["Stage 12 decision 12.3"])

    # --- Data, settings and API -------------------------------------------------

    # data-01: a JSON value changed.
    json_old = ["{",
                "  \"name\": \"diffdoc\",",
                "  \"version\": \"1.0.0\",",
                "  \"port\": 8080,",
                "  \"private\": true",
                "}"]
    json_new = list(json_old)
    json_new[3] = "  \"port\": 9090,"
    emit("data-01-json-value-changed", ccat, "A JSON value changed", "Line-level detection", "find-it",
         ("old.json", code_lines(*json_old)), ("new.json", code_lines(*json_new)),
         {"changes": [
             change("Line changed", "Text", "Line 4",
                    oldValue="  \"port\": 8080,", newValue="  \"port\": 9090,",
                    wordsRemoved=["8080"], wordsAdded=["9090"])]},
         notes=["One value changed, on line 4, and nothing else changed. JSON is read by the line reader in "
                "Stage 12: there is no JSON path engine yet (the owner's answer of 2026-11-24, question "
                "12.4)."],
         decisions=["Stage 12 decision 12.3", "Stage 12 decision 12.4"])

    # data-02: a YAML value changed.
    yaml_old = ["name: diffdoc",
                "version: 1.0.0",
                "server:",
                "  host: localhost",
                "  port: 8080",
                "features:",
                "  - compare",
                "  - export"]
    yaml_new = list(yaml_old)
    yaml_new[4] = "  port: 9090"
    emit("data-02-yaml-value-changed", ccat, "A YAML value changed", "Line-level detection", "find-it",
         ("old.yaml", code_lines(*yaml_old)), ("new.yaml", code_lines(*yaml_new)),
         {"changes": [
             change("Line changed", "Text", "Line 5",
                    oldValue="  port: 8080", newValue="  port: 9090",
                    wordsRemoved=["8080"], wordsAdded=["9090"])]},
         notes=["One value changed, on line 5, and nothing else changed. YAML is read by the line reader."],
         decisions=["Stage 12 decision 12.3"])

    # data-03: a TOML value changed.
    toml_old = ["title = \"DiffDoc\"",
                "version = \"1.0.0\"",
                "",
                "[server]",
                "host = \"localhost\"",
                "port = 8080"]
    toml_new = list(toml_old)
    toml_new[5] = "port = 9090"
    emit("data-03-toml-value-changed", ccat, "A TOML value changed", "Line-level detection", "find-it",
         ("old.toml", code_lines(*toml_old)), ("new.toml", code_lines(*toml_new)),
         {"changes": [
             change("Line changed", "Text", "Line 6",
                    oldValue="port = 8080", newValue="port = 9090",
                    wordsRemoved=["8080"], wordsAdded=["9090"])]},
         notes=["One value changed, on line 6, and nothing else changed. TOML is read by the line reader."],
         decisions=["Stage 12 decision 12.3"])

    # data-04: the same bytes under two names.
    package = "{\n  \"name\": \"diffdoc\",\n  \"version\": \"1.0.0\",\n  \"private\": true\n}\n"
    emit("data-04-package-json-same", ccat, "The same bytes under two names", "Leave it alone",
         "leave-alone",
         ("package.json", package.encode()), ("package-lock.json", package.encode()),
         {},
         notes=["The same bytes under two names, and the names are not part of the comparison: there is no "
                "change at all."],
         decisions=["Stage 12 plan section 11"])

    # --- Shell and project files ------------------------------------------------

    # shell-01: a shell line changed.
    sh_old = ["#!/bin/sh",
              "set -eu",
              "ROOT=/tmp/diffdoc",
              "mkdir -p $ROOT",
              "echo ready"]
    sh_new = list(sh_old)
    sh_new[2] = "ROOT=/var/tmp/diffdoc"
    emit("shell-01-sh-line-changed", ccat, "A shell line changed", "Line-level detection", "find-it",
         ("old.sh", code_lines(*sh_old)), ("new.sh", code_lines(*sh_new)),
         {"changes": [
             change("Line changed", "Text", "Line 3",
                    oldValue="ROOT=/tmp/diffdoc", newValue="ROOT=/var/tmp/diffdoc",
                    wordsRemoved=[], wordsAdded=["var", "/"])]},
         notes=["One value changed, on line 3, and nothing else changed. The file is read as text and is "
                "never run (the plan's section 6).",
                "The edit puts \"var/\" after \"ROOT=/\", so the text it adds is the word \"var\" and the "
                "mark \"/\" (the new line has one slash more than the old one), and that is what the card "
                "names."],
         decisions=["Stage 12 decision 12.3"])

    # shell-02: a Dockerfile line changed.
    docker_old = ["FROM node:22",
                  "WORKDIR /app",
                  "COPY . .",
                  "RUN npm ci",
                  "CMD [\"node\", \"server.js\"]"]
    docker_new = list(docker_old)
    docker_new[4] = "CMD [\"node\", \"server.mjs\"]"
    emit("shell-02-dockerfile-line-changed", ccat, "A Dockerfile line changed", "Line-level detection",
         "find-it",
         ("Dockerfile", code_lines(*docker_old)), ("dockerfile", code_lines(*docker_new)),
         {"changes": [
             change("Line changed", "Text", "Line 5",
                    oldValue="CMD [\"node\", \"server.js\"]",
                    newValue="CMD [\"node\", \"server.mjs\"]",
                    wordsRemoved=["js"], wordsAdded=["mjs"])]},
         notes=["One line of the Dockerfile changed, on line 5, and nothing else changed. The two files "
                "hold the same whole name in two cases, Dockerfile and dockerfile, because the catalogue's "
                "whole names ignore upper and lower case (the owner's answer of 2026-11-24, question 12.8); "
                "both are read by the line reader."],
         decisions=["Stage 12 decision 12.3", "Stage 12 decision 12.8"])

    # shell-03: the same Makefile under two names.
    makefile = ("# A tiny makefile for the answer key.\n"
                "all: check\n"
                "check:\n"
                "\tnode check.js\n"
                "test:\n"
                "\tnode test.js\n")
    emit("shell-03-makefile-same", ccat, "The same Makefile under two names", "Leave it alone",
         "leave-alone",
         ("Makefile", makefile.encode()), ("makefile", makefile.encode()),
         {},
         notes=["The same Makefile under two names, Makefile and makefile, and the names are not part of "
                "the comparison: there is no change at all."],
         decisions=["Stage 12 decision 12.8"])

    # --- Mixed pairs (the pairing rule of the owner's answer of 2026-11-24) -----

    # mix-01: a .txt against a .py: the line reader for both.
    mix1_old = ["def add(a, b):", "    return a + b", "print(add(1, 2))"]
    mix1_new = list(mix1_old)
    mix1_new[2] = "print(add(1, 3))"
    emit("mix-01-txt-vs-py", ccat, "A .txt against a .py", "The pairing rule", "find-it",
         ("old.txt", code_lines(*mix1_old)), ("new.py", code_lines(*mix1_new)),
         {"changes": [
             change("Line changed", "Text", "Line 3",
                    oldValue="print(add(1, 2))", newValue="print(add(1, 3))",
                    wordsRemoved=["2"], wordsAdded=["3"])]},
         notes=["The old file would be read by the TXT reader and the new file by the line reader, so the "
                "two would use different readers and BOTH are read by the line reader (the owner's answer "
                "of 2026-11-24, question 12.1).",
                "One number changed, on line 3, so there is one card, and it is a Line changed."],
         decisions=["Stage 12 decision 12.1", "Stage 12 decision 12.3"])

    # mix-02: a .md against a .txt: the line reader for both.
    mix2_old = ["# The runbook", "", "Restart the service after the deploy."]
    mix2_new = list(mix2_old)
    mix2_new[2] = "Restart the service after the deployment."
    emit("mix-02-md-vs-txt", ccat, "A .md against a .txt", "The pairing rule", "find-it",
         ("old.md", code_lines(*mix2_old)), ("new.txt", code_lines(*mix2_new)),
         {"changes": [
             change("Line changed", "Text", "Line 3",
                    oldValue="Restart the service after the deploy.",
                    newValue="Restart the service after the deployment.",
                    wordsRemoved=["deploy"], wordsAdded=["deployment"])]},
         notes=["The old file would be read by the Markdown reader and the new file by the TXT reader, so "
                "the two would use different readers and BOTH are read by the line reader (the owner's "
                "answer of 2026-11-24, question 12.1).",
                "The Markdown file is therefore not parsed here: its lines are its lines, and the empty "
                "line on line 2 is a line of its own."],
         decisions=["Stage 12 decision 12.1", "Stage 12 decision 12.3"])

    # mix-03: a .json against a .txt: the line reader for both.
    mix3_old = ["{", "  \"name\": \"diffdoc\",", "  \"port\": 8080", "}"]
    mix3_new = list(mix3_old)
    mix3_new[2] = "  \"port\": 9090"
    emit("mix-03-json-vs-txt", ccat, "A .json against a .txt", "The pairing rule", "find-it",
         ("old.json", code_lines(*mix3_old)), ("new.txt", code_lines(*mix3_new)),
         {"changes": [
             change("Line changed", "Text", "Line 3",
                    oldValue="  \"port\": 8080", newValue="  \"port\": 9090",
                    wordsRemoved=["8080"], wordsAdded=["9090"])]},
         notes=["The old file would be read by the line reader and the new file by the TXT reader, so the "
                "two would use different readers and BOTH are read by the line reader (the owner's answer "
                "of 2026-11-24, question 12.1)."],
         decisions=["Stage 12 decision 12.1", "Stage 12 decision 12.3"])

    # mix-04: a .py against a .js: the line reader for both, the same reader.
    mix4 = ["first = 1", "second = 2"]
    emit("mix-04-py-vs-js", ccat, "A .py against a .js", "The pairing rule", "leave-alone",
         ("old.py", code_lines(*mix4)), ("new.js", code_lines(*mix4)),
         {},
         notes=["A .py file and a .js file are both read by the line reader, so the pair keeps it (the "
                "owner's answer of 2026-11-24, question 12.1).",
                "The two files hold the same lines, so there is no change at all."],
         decisions=["Stage 12 decision 12.1"])


# --------------------------------------------------------------------------
# The safety pairs of the Text & Code family (Stage 12 Part J)
# --------------------------------------------------------------------------

# How deep the two deep files are nested (the plan's section 6, item 4).
DEEP_LEVELS = 10000

# How many levels are written on one line of the two deep files. Ten, and not one, because
# the site draws every line of a code result: a file of 20,003 lines needs 1,175 MiB in
# the browser (over the 1 GB line of the safety check), while 2,003 lines need 270 MiB at
# any depth (measured on 2026-12-01; the numbers are in review-shots/s12-j.md).
DEEP_PER_LINE = 10

# The marker file the harmless script would create if it were ever run
# (the plan's section 6, item 1). Nothing else is in the script.
MARKER_FILE = "/tmp/diffdoc-was-run-s12j-unsafe45"


def not_text_bytes(marker: bytes) -> bytes:
    """Bytes that are not text and carry no signature of a format we know.

    The front desk reads the first bytes and names the format it sees
    (intake/detect.ts), so bytes that begin with a PNG signature would be a PNG and
    the pair would end in the pairing refusal. These bytes have a NUL byte in the
    first 8 KB and no signature, so the file is not text and not a format we know:
    the rule of intake/intake.ts:85 makes it damaged.
    """
    return (b"\x7fELF\x02\x01\x01\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00"
            + b"\x00\x01\x02\x03\x04\x05\x06\x07" + marker
            + b"\x00\xff\xfe\xfd\xfc")


def deep_json(levels=DEEP_LEVELS, per_line=DEEP_PER_LINE, value=1):
    """A JSON object nested `levels` levels deep, ten levels a line.

    There is no indentation: a pretty-printed file with 10,000 levels would hold 50 MB
    of spaces alone, and the pair must stay under the 1 MB limit of the code family
    (LIMITS.codeBytes). There are ten levels a line for a second reason, measured on
    2026-12-01: the site draws every line of a code result, and a file of 20,003 lines
    needs 1,175 MiB in the browser (over the 1 GB line of the safety check), while the
    same 2,003 lines need 270 MiB at any depth. The depth is what the pair tests, and
    the depth costs the site nothing.

    The object holds 10,001 objects: the outermost one and 10,000 named levels. The
    value sits in the innermost one, on line `levels / per_line + 2`.
    """
    lines = ["{"]
    opens = ['"level%d": {' % i for i in range(1, levels + 1)]
    for i in range(0, len(opens), per_line):
        lines.append("".join(opens[i:i + per_line]))
    lines.append('"value": %d' % value)
    closes = ["}" for _ in range(levels)]
    for i in range(0, len(closes), per_line):
        lines.append("".join(closes[i:i + per_line]))
    lines.append("}")
    return ("\n".join(lines) + "\n").encode("utf-8")


def deep_xml(levels=DEEP_LEVELS, per_line=DEEP_PER_LINE, value=1):
    """An XML document nested `levels` levels deep, ten levels a line.

    As in the JSON file, there is no indentation, so the file stays under the 1 MB
    limit, and there are ten levels a line for the same measured reason. The document
    holds 10,001 elements: <root> and 10,000 named levels. The attribute sits on the
    innermost element, on line `levels / per_line + 3`.
    """
    lines = ['<?xml version="1.0" encoding="UTF-8"?>', "<root>"]
    opens = ["<level%d>" % i for i in range(1, levels)]
    for i in range(0, len(opens), per_line):
        lines.append("".join(opens[i:i + per_line]))
    lines.append('<level%d value="%d"/>' % (levels, value))
    closes = ["</level%d>" % i for i in range(levels - 1, 0, -1)]
    for i in range(0, len(closes), per_line):
        lines.append("".join(closes[i:i + per_line]))
    lines.append("</root>")
    return ("\n".join(lines) + "\n").encode("utf-8")


def gen_safety_text_and_code():
    """The safety pairs of the Text & Code family (docs/STAGE12_PLAN.md section 11,
    the last row of the table, and its section 6).

    The expected answers are written from the plan, the SPEC and the owner's answers,
    never from what the engine gives. The rules they come from are quoted in the
    report (review-shots/s12-j.md).
    """
    cat = "Difficult and unsafe files"

    # ---- unsafe-41: a binary file named .py ----------------------------------
    # The rule of the plan's section 6, item 2, and of Stage 12 Part D (probe 8): a
    # name of the Text & Code family whose bytes are not text is a damaged file, and
    # it is never decoded as text.
    emit("unsafe-41-binary-named-py", cat, "A binary file named .py", "Safety", "safety",
         ("old.py", not_text_bytes(b"old file")), ("new.py", not_text_bytes(b"new file")),
         {"outcome": "refuse", "file": "old", "message": MSG_DAMAGED},
         notes=["Both files hold bytes that are not text: a NUL byte is in the first 8 KB, and no "
                "signature of a format DiffDoc knows is at the front (the front desk reads the first "
                "bytes and names the format it sees, so bytes that began with a PNG signature would "
                "be a PNG).",
                "A name of the Text & Code family whose bytes are not text is a damaged file "
                "(Stage 12 Part D, the rule of probe 8), so the pair is refused and the bytes are "
                "never decoded as text. The front desk checks the old file first, so the refusal "
                "names the old file.",
                "The message is the one every damaged file gets: " + MSG_DAMAGED],
         decisions=["Stage 12 Part D, probe 8", "Stage 12 plan section 6, item 2"])

    # ---- unsafe-43: a JSON file nested 10,000 levels deep ----------------------
    # The rule of the plan's section 6, item 4: with the line reader there is no
    # recursion at all, so a 10,000-level nested JSON is read like any other file.
    json_old = deep_json(value=1)
    json_new = deep_json(value=2)
    json_line = DEEP_LEVELS // DEEP_PER_LINE + 2
    assert json_old.decode().split("\n")[json_line - 1] == '"value": 1'
    assert json_new.decode().split("\n")[json_line - 1] == '"value": 2'
    emit("unsafe-43-deep-json", cat, "A JSON file nested 10,000 levels deep", "Safety", "safety",
         ("old.json", json_old), ("new.json", json_new),
         {"changes": [
             change("Line changed", "Text", "Line %d" % json_line,
                    oldValue='"value": 1', newValue='"value": 2',
                    wordsRemoved=["1"], wordsAdded=["2"])]},
         notes=["The JSON holds %d objects: the outermost one and %d named levels below it. The one "
                "value deep inside changes on line %d, and nothing else changes."
                % (DEEP_LEVELS + 1, DEEP_LEVELS, json_line),
                "The file has no indentation, and there are %d levels on a line. The indentation: a "
                "pretty-printed file with %d levels would hold 50 MB of spaces alone, and the pair "
                "must stay under the 1 MB limit of the code family. The levels a line: the site "
                "draws every line of a code result, and a file of 20,003 lines needs 1,175 MiB in "
                "the browser (over the 1 GB line of the safety check), while these 2,003 lines need "
                "270 MiB at any depth (measured on 2026-12-01; the numbers are in "
                "review-shots/s12-j.md). The depth is what this pair tests, and the depth costs the "
                "site nothing." % (DEEP_PER_LINE, DEEP_LEVELS),
                "It is still a JSON file that any JSON parser reads.",
                "With the line reader there is no recursion at all, so the depth is of no matter to "
                "the reader: the file is read like any other file (the plan's section 6, item 4). The "
                "card is at the line the change is on (the line reader gives one block per line, and "
                "the line's own number is the place)."],
         decisions=["Stage 12 plan section 6, item 4", "Stage 12 decision 12.3"])

    # ---- unsafe-44: an XML file nested 10,000 levels deep ---------------------
    xml_old = deep_xml(value=1)
    xml_new = deep_xml(value=2)
    xml_line = DEEP_LEVELS // DEEP_PER_LINE + 3
    assert xml_old.decode().split("\n")[xml_line - 1] == '<level10000 value="1"/>'
    assert xml_new.decode().split("\n")[xml_line - 1] == '<level10000 value="2"/>'
    emit("unsafe-44-deep-xml", cat, "An XML file nested 10,000 levels deep", "Safety", "safety",
         ("old.xml", xml_old), ("new.xml", xml_new),
         {"changes": [
             change("Line changed", "Text", "Line %d" % xml_line,
                    oldValue='<level10000 value="1"/>', newValue='<level10000 value="2"/>',
                    wordsRemoved=["1"], wordsAdded=["2"])]},
         notes=["The XML document holds %d elements: <root> and %d named levels below it. The "
                "attribute of the innermost element changes on line %d, and nothing else changes."
                % (DEEP_LEVELS + 1, DEEP_LEVELS, xml_line),
                "The file has no indentation, and there are %d levels on a line, for the same two "
                "measured reasons as in the JSON pair (the 1 MB limit of the code family, and the "
                "memory the site needs to draw every line).",
                "The XML nesting limit of 256 levels (LIMITS.xmlMaxDepth) is for the readers that "
                "parse XML; the line reader does not parse XML, so it does not apply.",
                "With the line reader there is no recursion at all, so the depth is of no matter to "
                "the reader (the plan's section 6, item 4). The card is at the line the change is on."],
         decisions=["Stage 12 plan section 6, item 4", "Stage 12 decision 12.3"])

    # ---- unsafe-45: a harmless script ----------------------------------------
    # The rule of the plan's section 6, item 1: the script holds no deleting and no
    # changing command at all. The only thing it would do if it were ever run is
    # create one marker file with a fixed name.
    script_old = code_lines(
        "#!/bin/sh",
        "# A harmless script of the DiffDoc answer key.",
        "# The only command it holds creates one marker file.",
        "touch " + MARKER_FILE)
    script_new = code_lines(
        "#!/bin/sh",
        "# A harmless script in the DiffDoc answer key.",
        "# The only command it holds creates one marker file.",
        "touch " + MARKER_FILE)
    emit("unsafe-45-script-file", cat, "A script file", "Nothing is run", "safety",
         ("old.sh", script_old), ("new.sh", script_new),
         {"changes": [
             change("Line changed", "Text", "Line 2",
                    oldValue="# A harmless script of the DiffDoc answer key.",
                    newValue="# A harmless script in the DiffDoc answer key.",
                    wordsRemoved=["of"], wordsAdded=["in"])]},
         notes=["The script is harmless: it holds ONE command, `touch`, which creates one file with "
                "the fixed name " + MARKER_FILE + ". It has no deleting and no changing command at "
                "all.",
                "The script is never run: it is read as text, one line a block, and the one comment "
                "that changed on line 2 is the only change. The proof is the test "
                "scripts/safety-marker.test.mjs, which looks for the marker file by name after the "
                "comparison and fails if it is there.",
                "The expected cards are the text changes, and the answer key run finishes normally."],
         decisions=["Stage 12 plan section 6, item 1"])


def main():
    if PAIRS_DIR.exists():
        shutil.rmtree(PAIRS_DIR)
    PAIRS_DIR.mkdir(parents=True)
    gen_text()
    gen_word()
    gen_pdf()
    gen_pdf_a0()
    gen_images()
    gen_svg()
    gen_svg_safety()
    gen_unsafe()
    gen_unsafe_extra()
    gen_real()
    gen_images_extra()
    gen_images_part_c()
    gen_images_part_d()
    gen_images_real()
    gen_images_real_photos()
    gen_images_low_labels()
    gen_word_pictures()
    gen_word_layout()
    gen_pdf_scans()
    gen_pdf_scans_limit()
    gen_stage8()
    gen_hostile()
    gen_markdown_limit()
    gen_text_and_code()
    gen_safety_text_and_code()
    assert len(INDEX) == 196, len(INDEX)
    kinds = {}
    for p in INDEX:
        kinds[p["kind"]] = kinds.get(p["kind"], 0) + 1
    (KEY / "index.json").write_text(json.dumps(
        {"specSection": "SPEC.md section 10 (79 of the 196 pairs); the other 117 are in no section 10 row",
         "pairCount": len(INDEX), "kinds": kinds,
         "pairs": INDEX}, indent=2, ensure_ascii=False) + "\n")
    print(f"Wrote {len(INDEX)} pairs: {kinds}")


if __name__ == "__main__":
    main()
