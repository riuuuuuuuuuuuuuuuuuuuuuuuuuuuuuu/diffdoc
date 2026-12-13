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
# Stage 13 Part F, the owner's answer of 2026-12-12, 13.19: the pairing refusal. It replaces the
# sentence of Stage 12 Part H, the owner's answer of 2026-11-30, 12.19.
MSG_CANT_PAIR = ("These two files can't be compared with each other. Choose two files of the "
                 "same kind: two PDF, DOCX, DOC, ODT or RTF files, two text or code files, "
                 "two images, or two SVG files.")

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
          "message": "This file is 2.1 MB. DiffDoc compares files up to 2 MB."},
         notes=["new.txt is not stored. It is built on demand by " + HOSTILE_BUILDER +
                ": 2,100,000 bytes, over the 2 MB text limit (the owner's answer of 2026-12-02, "
                "12.35). The size check runs before any byte of the file is read (IN-5)."],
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
                "A text file is still compared up to 2 MB (12.35)."],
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

# How many levels are written on one line of the two deep files: one, the normal form (the
# owner's answer of 2026-12-01, 12.29). The two files are 20,003 and 20,004 lines.
DEEP_PER_LINE = 1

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
    """An XML document nested `levels` levels deep, one level a line.

    As in the JSON file, there is no indentation, so the file stays under the 1 MB limit,
    and the levels are one a line: the normal form (the owner's answer of 2026-12-01,
    12.29), so the file has 20,004 lines.

    The document holds 10,001 elements: <root> and 10,000 nested ones. The attribute sits
    on the innermost one, on line `levels / per_line + 3` (10,003).
    """
    lines = ['<?xml version="1.0" encoding="UTF-8"?>', "<root>"]
    opens = ["<a>" for _ in range(levels)]
    for i in range(0, len(opens), per_line):
        lines.append("".join(opens[i:i + per_line]))
    lines.append('<a value="%d"/>' % value)
    closes = ["</a>" for _ in range(levels)]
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
                "The file has no indentation, and the levels are one a line: the normal form (the "
                "owner's answer of 2026-12-01, 12.29), so the file has 20,003 lines. The "
                "indentation: a pretty-printed file with %d levels would hold 50 MB of spaces "
                "alone, and the pair must stay under the 1 MB limit of the code family."
                % DEEP_LEVELS,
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
    assert xml_old.decode().split("\n")[xml_line - 1] == '<a value="1"/>'
    assert xml_new.decode().split("\n")[xml_line - 1] == '<a value="2"/>'
    emit("unsafe-44-deep-xml", cat, "An XML file nested 10,000 levels deep", "Safety", "safety",
         ("old.xml", xml_old), ("new.xml", xml_new),
         {"changes": [
             change("Line changed", "Text", "Line %d" % xml_line,
                    oldValue='<a value="1"/>', newValue='<a value="2"/>',
                    wordsRemoved=["1"], wordsAdded=["2"])]},
         notes=["The XML document holds %d elements: <root> and %d nested ones below it. The "
                "attribute of the innermost element changes on line %d, and nothing else changes."
                % (DEEP_LEVELS + 1, DEEP_LEVELS, xml_line),
                "The file has no indentation, and the levels are one a line: the normal form (the "
                "owner's answer of 2026-12-01, 12.29), so the file has 20,004 lines. The "
                "indentation: as in the JSON pair, a pretty-printed file with %d levels would hold "
                "50 MB of spaces alone." % DEEP_LEVELS,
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


# --------------------------------------------------------------------------
# Stage 13 Part H: the answer key for ODT, RTF and DOC
# (docs/STAGE13_PLAN.md section 9 and Part H; the owner's answers 13.9, 13.16 and 13.17)
# --------------------------------------------------------------------------
#
# The files are written by this generator, byte by byte, as every other pair is: an ODT is a zip
# of XML parts, an RTF is text, and a DOC is a Compound File container whose header, FAT,
# directory and mini FAT are written here (13.17: no new tool, no Node step and no new Python
# package), so the files the DOC reader is checked on are independent of `cfb`.
#
# Every writer mirrors the reader's own test fixture
# (packages/engine/src/readers/{docx,odt,rtf,doc}/fixture.ts and
# packages/engine/src/intake/misnamedFiles.fixture.ts), so the two cannot disagree; the
# byte-for-byte comparison of the two is in review-shots/s13-h/.

# ---- the zip the readers' own fixtures write (readers/docx/fixture.ts buildZip) ----


def _deflate(raw):
    """Raw deflate, the only packed form the package reader inflates."""
    c = zlib.compressobj(6, zlib.DEFLATED, -15)
    return c.compress(raw) + c.flush()


def fixture_zip(entries):
    """A zip of the entries, in order, written the way the readers' own fixture writes one: the
    local header, the name and the packed bytes, then the central directory and its end record.
    CRCs are 0, as the fixture writes them; no reader checks them.

    An entry is a dict: name, data (bytes or str), method (8 deflate, 0 stored), and the two
    lies a hostile file tells: declared (the unpacked size) and declared_packed."""
    out = bytearray()
    central = bytearray()
    offset = 0
    for e in entries:
        name = e["name"].encode("utf-8")
        data = e["data"]
        if isinstance(data, str):
            data = data.encode("utf-8")
        method = e.get("method", 8)
        packed = _deflate(data) if method == 8 else data
        declared = e.get("declared", len(data))
        declared_packed = e.get("declared_packed", len(packed))
        local = bytearray(30)
        struct.pack_into("<I", local, 0, 0x04034b50)
        struct.pack_into("<H", local, 8, method)
        struct.pack_into("<I", local, 18, len(packed))
        struct.pack_into("<I", local, 22, declared)
        struct.pack_into("<H", local, 26, len(name))
        out += local + name + packed
        entry = bytearray(46)
        struct.pack_into("<I", entry, 0, 0x02014b50)
        struct.pack_into("<H", entry, 10, method)
        struct.pack_into("<I", entry, 20, declared_packed)
        struct.pack_into("<I", entry, 24, declared)
        struct.pack_into("<H", entry, 28, len(name))
        struct.pack_into("<I", entry, 42, offset)
        central += entry + name
        offset += 30 + len(name) + len(packed)
    end = bytearray(22)
    struct.pack_into("<I", end, 0, 0x06054b50)
    struct.pack_into("<H", end, 8, min(len(entries), 0xffff))
    struct.pack_into("<H", end, 10, min(len(entries), 0xffff))
    struct.pack_into("<I", end, 12, len(central))
    struct.pack_into("<I", end, 16, offset)
    return bytes(out + central + end)


# ---- ODT (readers/odt/fixture.ts) ----

ODT_NS = ('xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
          'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" '
          'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" '
          'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" '
          'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" '
          'xmlns:xlink="http://www.w3.org/1999/xlink" '
          'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" '
          'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" '
          'xmlns:dc="http://purl.org/dc/elements/1.1/" '
          'xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"')
ODT_TYPE = "application/vnd.oasis.opendocument.text"
ODT_MANIFEST = ('<?xml version="1.0"?><manifest:manifest '
                'xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" '
                'manifest:version="1.2"/>')
ODT_DEFAULT_MASTER = ('<style:page-layout style:name="pm1">'
                       '<style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" '
                       'style:print-orientation="portrait" fo:margin-top="2cm" fo:margin-bottom="2cm" '
                       'fo:margin-left="2cm" fo:margin-right="2cm"/>'
                       '</style:page-layout>'
                       '<style:master-page style:name="Standard" style:page-layout-name="pm1"/>')
ODT_DEFAULT_META = "<dc:title>Probe</dc:title><dc:creator>DiffDoc</dc:creator>"


def build_odt(body=None, content_styles="", content_xml=None, named_styles="", style_automatic="",
              master_styles=None, styles_xml=None, no_styles=False, meta=None, meta_xml=None,
              manifest_xml=None, mimetype=None, pictures=(), extra=(), reverse=False, stored=False,
              declared_size=None, declared_sizes=None):
    """A small, valid OpenDocument Text file, written as readers/odt/fixture.ts writes one."""
    method = 0 if stored else 8
    declared_sizes = declared_sizes or {}

    def entry(name, data, force=None):
        e = {"name": name, "data": data, "method": method if force is None else force}
        if declared_size is not None:
            e["declared"] = declared_size
        if name in declared_sizes:
            e["declared"] = declared_sizes[name]
        return e

    content = content_xml if content_xml is not None else (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<office:document-content {ODT_NS} office:version="1.2">\n'
        f' <office:automatic-styles>{content_styles}</office:automatic-styles>\n'
        f' <office:body><office:text>{body if body is not None else "<text:p>Hello</text:p>"}'
        '</office:text></office:body>\n'
        '</office:document-content>')
    styles = styles_xml if styles_xml is not None else (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<office:document-styles {ODT_NS} office:version="1.2">\n'
        f' <office:styles>{named_styles}</office:styles>\n'
        f' <office:automatic-styles>{style_automatic}</office:automatic-styles>\n'
        f' <office:master-styles>{master_styles if master_styles is not None else ODT_DEFAULT_MASTER}'
        '</office:master-styles>\n'
        '</office:document-styles>')
    meta_part = meta_xml if meta_xml is not None else (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<office:document-meta {ODT_NS} office:version="1.2">\n'
        f' <office:meta>{meta if meta is not None else ODT_DEFAULT_META}</office:meta>\n'
        '</office:document-meta>')
    rest = [entry("META-INF/manifest.xml", manifest_xml if manifest_xml is not None else ODT_MANIFEST),
            entry("content.xml", content)]
    if not no_styles:
        rest.append(entry("styles.xml", styles))
    rest.append(entry("meta.xml", meta_part))
    for p in pictures:
        rest.append(entry("Pictures/" + p["name"], p["data"]))
    rest.extend(extra)
    if reverse:
        rest = list(reversed(rest))
    # `mimetype` is always first and stored, as an ODF package requires.
    return fixture_zip([entry("mimetype", mimetype if mimetype is not None else ODT_TYPE, 0)] + rest)


# ---- RTF (readers/rtf/fixture.ts) ----

RTF_DECLARATIONS = "\r\n".join([
    '{\\fonttbl{\\f0\\fnil\\fcharset0 Arial;}{\\f1\\fnil\\fcharset0 Times New Roman;}}',
    '{\\colortbl ;\\red0\\green0\\blue0;\\red255\\green0\\blue0;}',
    '{\\stylesheet{\\s0\\ql Normal;}{\\s1\\qc\\b\\fs32 Heading 1;}}',
])


def latin1_bytes(source):
    """One byte per character: the RTF format's own encoding of its source."""
    return bytes(ord(c) & 0xff for c in source)


def build_rtf(head=None, declarations=None, body=None, source=None, newline="\r\n"):
    """A small, valid RTF file, written as readers/rtf/fixture.ts writes one."""
    if source is not None:
        return latin1_bytes(source) if isinstance(source, str) else bytes(source)
    lines = ['{\\rtf1' + (head if head is not None else '\\ansi\\ansicpg1252\\deff0'),
             declarations if declarations is not None else RTF_DECLARATIONS,
             body if body is not None else '\\pard\\plain Hello\\par',
             '}']
    return latin1_bytes(newline.join(lines))


# ---- DOC: the Compound File container (readers/doc/containerFixture.ts) ----

CFB_SECTOR = 512
CFB_MINI_SECTOR = 64
CFB_MINI_CUTOFF = 4096
CFB_END_OF_CHAIN = 0xfffffffe
CFB_FAT_SECTOR = 0xfffffffd
CFB_FREE_SECTOR = 0xffffffff
CFB_NO_STREAM = 0xffffffff
CFB_ENTRY_SIZE = 128


def _b_u16(b, at, value):
    b[at] = value & 0xff
    b[at + 1] = (value >> 8) & 0xff


def _b_u32(b, at, value):
    b[at] = value & 0xff
    b[at + 1] = (value >> 8) & 0xff
    b[at + 2] = (value >> 16) & 0xff
    b[at + 3] = (value >> 24) & 0xff


def build_container(streams, storages=(), filler=0, cycle_at=None, broken_header=False):
    """One Compound File container ([MS-CFB] 2.2): a 512-byte header, then sectors of 512 bytes.
    A stream of 4096 bytes or more is kept in whole sectors; a smaller one in the mini stream,
    whose sectors are 64 bytes and whose chain is the mini FAT. Written as
    readers/doc/containerFixture.ts writes one."""
    entries = [{"name": "Root Entry", "type": 5, "start": CFB_END_OF_CHAIN, "size": 0}]
    for s in streams:
        entries.append({"name": s["name"], "type": 2, "start": CFB_END_OF_CHAIN, "size": len(s["data"])})
    for name in storages:
        entries.append({"name": name, "type": 1, "start": CFB_END_OF_CHAIN, "size": 0})
    for k in range(filler):
        entries.append({"name": "filler%d" % k, "type": 2, "start": CFB_END_OF_CHAIN, "size": 0})

    # The mini stream: every stream under the cut-off, each starting on a mini-sector boundary.
    mini_parts = []
    mini_fat = []
    mini_sectors = 0
    mini_start = {}
    for s in streams:
        n = len(s["data"])
        if n == 0 or n >= CFB_MINI_CUTOFF:
            continue
        first = mini_sectors
        count = -(-n // CFB_MINI_SECTOR)
        for k in range(count):
            mini_fat.append(CFB_END_OF_CHAIN if k == count - 1 else first + k + 1)
        padded = bytearray(count * CFB_MINI_SECTOR)
        padded[:n] = s["data"]
        mini_parts.append(padded)
        mini_sectors += count
        mini_start[s["name"]] = first
    mini_stream = bytearray(mini_sectors * CFB_MINI_SECTOR)
    at = 0
    for part in mini_parts:
        mini_stream[at:at + len(part)] = part
        at += len(part)

    # Sector allocation: the big streams, the mini stream, the directory, the mini FAT, the FAT.
    counter = {"next": 0}

    def allocate(count):
        first = counter["next"]
        counter["next"] += count
        return first

    def find_entry(name):
        for e in entries:
            if e["name"] == name and e["type"] == 2:
                return e
        raise KeyError(name)

    chains = []
    big_start = {}
    for s in streams:
        n = len(s["data"])
        if n < CFB_MINI_CUTOFF:
            continue
        count = -(-n // CFB_SECTOR)
        first = allocate(count)
        big_start[s["name"]] = first
        chains.append({"first": first, "count": count})
        find_entry(s["name"])["start"] = first
    for s in streams:
        n = len(s["data"])
        if n == 0 or n >= CFB_MINI_CUTOFF:
            continue
        find_entry(s["name"])["start"] = mini_start[s["name"]]

    mini_stream_first = allocate(-(-len(mini_stream) // CFB_SECTOR)) if mini_sectors > 0 else CFB_END_OF_CHAIN
    if mini_sectors > 0:
        chains.append({"first": mini_stream_first, "count": -(-len(mini_stream) // CFB_SECTOR)})
    entries[0]["start"] = mini_stream_first
    entries[0]["size"] = len(mini_stream)

    directory_sectors = -(-len(entries) // (CFB_SECTOR // CFB_ENTRY_SIZE))
    directory_first = allocate(directory_sectors)
    chains.append({"first": directory_first, "count": directory_sectors})

    mini_fat_sectors = -(-(mini_sectors * 4) // CFB_SECTOR) if mini_sectors > 0 else 0
    mini_fat_first = allocate(mini_fat_sectors) if mini_fat_sectors > 0 else CFB_END_OF_CHAIN
    if mini_fat_sectors > 0:
        chains.append({"first": mini_fat_first, "count": mini_fat_sectors})

    # The FAT describes every sector, itself included, so its size is found by repeating.
    fat_sectors = 1
    while True:
        needed = -(-(counter["next"] + fat_sectors) // (CFB_SECTOR // 4))
        if needed == fat_sectors:
            break
        fat_sectors = needed
    if fat_sectors > 109:
        raise ValueError("this writer lists at most 109 FAT sectors in the header")
    fat_first = allocate(fat_sectors)

    fat = [CFB_FREE_SECTOR] * (fat_sectors * (CFB_SECTOR // 4))
    for chain in chains:
        for k in range(chain["count"]):
            fat[chain["first"] + k] = (CFB_END_OF_CHAIN if k == chain["count"] - 1
                                       else chain["first"] + k + 1)
    for k in range(fat_sectors):
        fat[fat_first + k] = CFB_FAT_SECTOR
    if cycle_at is not None and 0 < cycle_at < counter["next"]:
        # A two-sector cycle: the sector points back at the one before it, which points at it again.
        fat[cycle_at] = cycle_at - 1
        fat[cycle_at - 1] = cycle_at

    out = bytearray(CFB_SECTOR + counter["next"] * CFB_SECTOR)
    out[0:8] = bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe0 if broken_header else 0xe1])
    _b_u16(out, 0x18, 0x003e)
    _b_u16(out, 0x1a, 3)
    _b_u16(out, 0x1c, 0xfffe)
    _b_u16(out, 0x1e, 9)
    _b_u16(out, 0x20, 6)
    _b_u32(out, 0x28, 0)
    _b_u32(out, 0x2c, fat_sectors)
    _b_u32(out, 0x30, directory_first)
    _b_u32(out, 0x34, 0)
    _b_u32(out, 0x38, CFB_MINI_CUTOFF)
    _b_u32(out, 0x3c, mini_fat_first)
    _b_u32(out, 0x40, mini_fat_sectors)
    _b_u32(out, 0x44, CFB_END_OF_CHAIN)
    _b_u32(out, 0x48, 0)
    for k in range(109):
        _b_u32(out, 0x4c + 4 * k, fat_first + k if k < fat_sectors else CFB_FREE_SECTOR)

    def sector_at(index):
        return CFB_SECTOR + index * CFB_SECTOR

    for s in streams:
        n = len(s["data"])
        if n < CFB_MINI_CUTOFF:
            continue
        first = big_start[s["name"]]
        count = -(-n // CFB_SECTOR)
        for k in range(count):
            part = s["data"][k * CFB_SECTOR:min(n, (k + 1) * CFB_SECTOR)]
            start = sector_at(first + k)
            out[start:start + len(part)] = part
    if mini_sectors > 0:
        count = -(-len(mini_stream) // CFB_SECTOR)
        for k in range(count):
            part = mini_stream[k * CFB_SECTOR:min(len(mini_stream), (k + 1) * CFB_SECTOR)]
            start = sector_at(mini_stream_first + k)
            out[start:start + len(part)] = part
        fat_bytes = bytearray(mini_fat_sectors * CFB_SECTOR)
        for k, value in enumerate(mini_fat):
            _b_u32(fat_bytes, 4 * k, value)
        for k in range(mini_fat_sectors):
            start = sector_at(mini_fat_first + k)
            out[start:start + CFB_SECTOR] = fat_bytes[k * CFB_SECTOR:(k + 1) * CFB_SECTOR]

    # The directory: every entry is 128 bytes ([MS-CFB] 2.6.1).
    directory = bytearray(directory_sectors * CFB_SECTOR)
    for index, e in enumerate(entries):
        at2 = index * CFB_ENTRY_SIZE
        for k, ch in enumerate(e["name"]):
            _b_u16(directory, at2 + 2 * k, ord(ch))
        _b_u16(directory, at2 + 0x40, (len(e["name"]) + 1) * 2)
        directory[at2 + 0x42] = e["type"]
        directory[at2 + 0x43] = 1
        _b_u32(directory, at2 + 0x44, CFB_NO_STREAM)
        _b_u32(directory, at2 + 0x48, index + 1 if index + 1 < len(entries) else CFB_NO_STREAM)
        # The root's child is the first entry after it; every other entry is a leaf of that chain.
        _b_u32(directory, at2 + 0x4c, 1 if index == 0 and len(entries) > 1 else CFB_NO_STREAM)
        _b_u32(directory, at2 + 0x74, e["start"])
        _b_u32(directory, at2 + 0x78, e["size"])
    for k in range(directory_sectors):
        start = sector_at(directory_first + k)
        out[start:start + CFB_SECTOR] = directory[k * CFB_SECTOR:(k + 1) * CFB_SECTOR]

    fat_bytes = bytearray(fat_sectors * CFB_SECTOR)
    for k, value in enumerate(fat):
        _b_u32(fat_bytes, 4 * k, value)
    for k in range(fat_sectors):
        start = sector_at(fat_first + k)
        out[start:start + CFB_SECTOR] = fat_bytes[k * CFB_SECTOR:(k + 1) * CFB_SECTOR]
    return bytes(out)


# ---- DOC: the Word 97-2003 structures (readers/doc/docFixture.ts) ----

DOC_TEXT_AT = 1024
DOC_DOP_SIZE = 500
DOC_SECTOR = 512
DOC_SPRM = {
    "cFRMarkDel": 0x0800, "cFBold": 0x0835, "cFItalic": 0x0836, "cKul": 0x2a3e, "cIco": 0x2a42,
    "cHps": 0x4a43, "cRgFtc0": 0x4a4f, "cFSpec": 0x0855, "cPicLocation": 0x6a03,
    "pFPageBreakBefore": 0x2407, "pFInTable": 0x2416, "pFTtp": 0x2417, "pOutLvl": 0x2640,
    "sBkc": 0x3009, "sFTitlePage": 0x300a, "sBOrientation": 0x301d, "sXaPage": 0xb01f,
    "sYaPage": 0xb020, "sDxaLeft": 0xb021, "sDxaRight": 0xb022, "sDyaTop": 0x9023,
    "sDyaBottom": 0x9024,
}
DOC_SPECIAL_CODES = {"picture": 0x01, "footnote": 0x02, "comment": 0x05, "object": 0x08,
                     "fieldBegin": 0x13, "fieldSeparator": 0x14, "fieldEnd": 0x15}


class Bytes:
    """A growable byte buffer that can also be written at an offset (docFixture.ts's Bytes)."""

    def __init__(self):
        self.b = bytearray()

    def __len__(self):
        return len(self.b)

    def set(self, at, value):
        while len(self.b) <= at:
            self.b.append(0)
        self.b[at] = value & 0xff

    def write(self, at, values):
        for k, value in enumerate(values):
            self.set(at + k, value)

    def push_all(self, values):
        for value in values:
            self.set(len(self.b), value)

    def push(self, *values):
        for value in values:
            self.set(len(self.b), value)

    def pad_to(self, offset):
        while len(self.b) < offset:
            self.b.append(0)

    def to_bytes(self):
        return bytes(self.b)


def u16(buf, at, value):
    buf.write(at, [value & 0xff, (value >> 8) & 0xff])


def u32(buf, at, value):
    buf.write(at, [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff])


def prl(sprm, operand):
    """A Prl: the sprm, then its operand."""
    return [sprm & 0xff, (sprm >> 8) & 0xff] + list(operand)


def _run_prls(run, picture_position):
    out = []
    if run.get("deleted"):
        out += prl(DOC_SPRM["cFRMarkDel"], [1])
    if run.get("bold"):
        out += prl(DOC_SPRM["cFBold"], [1])
    if run.get("italic"):
        out += prl(DOC_SPRM["cFItalic"], [1])
    if run.get("underline"):
        out += prl(DOC_SPRM["cKul"], [1])
    if run.get("size") is not None:
        out += prl(DOC_SPRM["cHps"], [run["size"] & 0xff, (run["size"] >> 8) & 0xff])
    if run.get("font") is not None:
        out += prl(DOC_SPRM["cRgFtc0"], [run["font"] & 0xff, (run["font"] >> 8) & 0xff])
    if run.get("colour") is not None:
        out += prl(DOC_SPRM["cIco"], [run["colour"]])
    if run.get("special") is not None:
        out += prl(DOC_SPRM["cFSpec"], [1])
        if run["special"] == "picture" and picture_position is not None:
            v = picture_position
            out += prl(DOC_SPRM["cPicLocation"], [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff])
    return out


def _para_prls(paragraph):
    out = []
    if paragraph.get("outlineLevel") is not None:
        out += prl(DOC_SPRM["pOutLvl"], [paragraph["outlineLevel"]])
    if paragraph.get("pageBreakBefore"):
        out += prl(DOC_SPRM["pFPageBreakBefore"], [1])
    if paragraph.get("inTable") or paragraph.get("cellEnd") or paragraph.get("rowEnd"):
        out += prl(DOC_SPRM["pFInTable"], [1])
    if paragraph.get("rowEnd"):
        out += prl(DOC_SPRM["pFTtp"], [1])
    return out


def _paragraph_chars(paragraph, picture_positions, picture_from):
    runs = paragraph.get("runs") or [{"text": paragraph.get("text") or ""}]
    chars = []
    written = []
    picture = picture_from
    for index, run in enumerate(runs):
        position = None
        if run.get("special") == "picture":
            position = picture_positions[picture] if picture < len(picture_positions) else None
            picture += 1
        written.append({"prls": _run_prls(run, position)})
        if run.get("special") is not None:
            chars.append({"code": DOC_SPECIAL_CODES[run["special"]], "run": index, "para": 0})
            continue
        if run.get("pageBreak"):
            chars.append({"code": 0x0c, "run": index, "para": 0})
            continue
        for character in (run.get("text") or ""):
            chars.append({"code": ord(character), "run": index, "para": 0})
    mark = 0x07 if (paragraph.get("rowEnd") or paragraph.get("cellEnd")) else (
        0x0c if paragraph.get("sectionEnd") else 0x0d)
    written.append({"prls": []})
    chars.append({"code": mark, "run": len(written) - 1, "para": 0})
    return {"chars": chars, "runs": written,
            "para": {"istd": paragraph.get("style") or 0, "prls": _para_prls(paragraph)},
            "pictures": picture}


def _chpx_fkp(runs):
    """One ChpxFkp page ([MS-DOC] 2.9.33)."""
    page = bytearray(DOC_SECTOR)
    count = len(runs)
    for k, run in enumerate(runs):
        struct.pack_into("<I", page, 4 * k, run["from"])
        struct.pack_into("<I", page, 4 * (k + 1), run["to"])
    at = 4 * (count + 1) + count
    if at % 2 == 1:
        at += 1
    for k, run in enumerate(runs):
        page[4 * (count + 1) + k] = at // 2
        page[at] = len(run["prls"])
        page[at + 1:at + 1 + len(run["prls"])] = bytes(run["prls"])
        at += 1 + len(run["prls"])
        if at % 2 == 1:
            at += 1
    page[DOC_SECTOR - 1] = count
    return bytes(page)


def _papx_fkp(paras):
    """One PapxFkp page ([MS-DOC] 2.9.174)."""
    page = bytearray(DOC_SECTOR)
    count = len(paras)
    for k, para in enumerate(paras):
        struct.pack_into("<I", page, 4 * k, para["from"])
        struct.pack_into("<I", page, 4 * (k + 1), para["to"])
    at = 4 * (count + 1) + 13 * count
    if at % 2 == 1:
        at += 1
    for k, para in enumerate(paras):
        page[4 * (count + 1) + 13 * k] = at // 2
        body = [para["istd"] & 0xff, (para["istd"] >> 8) & 0xff] + list(para["prls"])
        if len(body) % 2 == 1:
            page[at] = (len(body) + 1) // 2
            page[at + 1:at + 1 + len(body)] = bytes(body)
            at += 1 + len(body)
        else:
            page[at] = 0
            page[at + 1] = len(body) // 2
            page[at + 2:at + 2 + len(body)] = bytes(body)
            at += 2 + len(body)
    page[DOC_SECTOR - 1] = count
    return bytes(page)


def _pack(items, fixed, size, max_items):
    """Split items into pages that fit in 511 bytes, with at most `max_items` items in one page."""
    pages = []
    page = []
    used = 0
    for item in items:
        if page and (len(page) >= max_items or fixed(len(page) + 1) + used + size(item) > DOC_SECTOR - 1):
            pages.append(page)
            page = []
            used = 0
        used += size(item)
        page.append(item)
    if page:
        pages.append(page)
    return pages


def _font_table(fonts):
    """The SttbfFfn ([MS-DOC] 2.9.286): the font names, each in an FFN."""
    out = Bytes()
    u16(out, 0, len(fonts))
    u16(out, 2, 0)
    at = 4
    for font in fonts:
        ffn = Bytes()
        ffn.push(0x00, 0x00, 0x90, 0x01, 0x00)  # ffid, wWeight (400), chs, ixchSzAlt
        ffn.push_all([0] * 10)  # panose
        ffn.push_all([0] * 24)  # fs
        for character in font:
            u16(ffn, len(ffn), ord(character))
        u16(ffn, len(ffn), 0)  # the terminating null
        out.set(at, len(ffn))
        out.write(at + 1, ffn.to_bytes())
        at += 1 + len(ffn)
    return out.to_bytes()


def _style_sheet(styles):
    """The STSH ([MS-DOC] 2.9.271): the style sheet, with the fixed-index styles the file must hold."""
    fixed = [{"name": "Normal", "sti": 0, "stk": 1}]
    fixed += [{"name": "heading %d" % level, "sti": level, "stk": 1} for level in range(1, 10)]
    fixed += [{"name": "Default Paragraph Font", "sti": 65, "stk": 2},
              {"name": "Normal Table", "sti": 105, "stk": 3},
              {"name": "No List", "sti": 107, "stk": 4},
              {"name": "reserved", "sti": 0, "stk": 1},
              {"name": "reserved", "sti": 0, "stk": 1}]
    entries = fixed + list(styles)
    stshi = Bytes()
    u16(stshi, 0, len(entries))  # Stshif.cstd
    u16(stshi, 2, 10)  # Stshif.cbSTDBaseInFile: an StdfBase only
    u16(stshi, 4, 0x0001)  # fStdStylenamesWritten
    u16(stshi, 6, 0x006a)  # stiMaxWhenSaved
    u16(stshi, 8, 15)  # istdMaxFixedWhenSaved
    u16(stshi, 10, 0)
    u16(stshi, 12, 0)
    u16(stshi, 14, 0)
    u16(stshi, 16, 0)
    u16(stshi, 18, 0)
    u16(stshi, 20, 4)  # StshiLsd.cbLSD
    stshi.pad_to(22 + 4 * 0x6a)
    stshi.pad_to(len(stshi) + 8)  # the two empty LPStshiGrpPrl
    out = Bytes()
    u16(out, 0, len(stshi))
    out.write(2, stshi.to_bytes())
    at = 2 + len(stshi)
    for istd, style in enumerate(entries):
        std = Bytes()
        stk = style.get("stk", 1)
        sti = style.get("sti", 0x0ffe)
        u16(std, 0, (((stk << 12) | (sti & 0x0fff)) & 0xffff))
        u16(std, 2, ((2 if stk == 1 else 1) << 12) | ((style.get("basedOn", 0x0fff)) & 0x0fff))
        u16(std, 4, istd)  # istdNext
        u16(std, 6, 0)  # bchUpe
        u16(std, 8, 0)  # grfstd
        u16(std, 10, len(style["name"]))  # xstzName: cch
        name_at = 12
        for character in style["name"]:
            u16(std, name_at, ord(character))
            name_at += 2
        u16(std, name_at, 0)
        name_at += 2
        chpx = []
        if style.get("bold"):
            chpx += prl(DOC_SPRM["cFBold"], [1])
        if style.get("italic"):
            chpx += prl(DOC_SPRM["cFItalic"], [1])
        if style.get("size") is not None:
            chpx += prl(DOC_SPRM["cHps"], [style["size"] & 0xff, (style["size"] >> 8) & 0xff])
        if stk == 1:
            # LPUpxPapx: cbUpx, then the istd and the paragraph properties (none here).
            u16(std, name_at, 2)
            u16(std, name_at + 2, istd)
            name_at += 4
        # LPUpxChpx: cbUpx, then the character properties, padded to an even length.
        u16(std, name_at, len(chpx))
        std.write(name_at + 2, chpx)
        name_at += 2 + len(chpx) + (len(chpx) % 2)
        written = std.to_bytes()
        u16(out, at, len(written))
        out.write(at + 2, written)
        at += 2 + len(written) + (len(written) % 2)
    return out.to_bytes()


def _dop(pages, facing):
    """The Dop ([MS-DOC] 2.7.2): DopBase.fFacingPages in the first byte, DopBase.cPg at offset 48."""
    out = bytearray(DOC_DOP_SIZE)
    if facing:
        out[0] = 0x01
    if pages is not None:
        struct.pack_into("<h", out, 48, pages)
    return bytes(out)


def picture_record(image):
    """A picture in the Data stream: a PICF of 68 bytes, then the OfficeArt BLIP record."""
    total = 68 + 8 + 16 + 1 + len(image)
    out = bytearray(total)
    struct.pack_into("<i", out, 0, total)  # PICF.lcb
    struct.pack_into("<H", out, 4, 68)  # PICF.cbHeader
    struct.pack_into("<h", out, 6, 0x0064)  # MFPF.mm: MM_SHAPE
    struct.pack_into("<h", out, 0x1c, 1440)  # PICMID.dxaGoal, in twips
    struct.pack_into("<h", out, 0x1e, 720)  # PICMID.dyaGoal
    struct.pack_into("<H", out, 0x20, 1000)  # PICMID.mx
    struct.pack_into("<H", out, 0x22, 1000)  # PICMID.my
    at = 68
    struct.pack_into("<H", out, at, 0x6e0)
    struct.pack_into("<H", out, at + 2, 0xf01e)
    struct.pack_into("<I", out, at + 4, 16 + 1 + len(image))
    out[at + 8 + 16] = 0xff  # the tag
    out[at + 8 + 16 + 1:] = image
    return bytes(out)


def summary_information(properties, dates=()):
    """The `\\005SummaryInformation` stream ([MS-OLEPS] 2.21 and 3.1). `dates` holds the two
    date properties of the property set (PIDSI_CREATE_DTM 12 and PIDSI_LASTSAVE_DTM 13, a
    VT_FILETIME of eight bytes), which the reader never reads: the pair doc-14 proves it."""
    values = []

    def text(pid, value):
        if value is None:
            return
        raw = list(value.encode("utf-8")) + [0]
        values.append({"id": pid, "type": 0x001e,
                       "bytes": [len(raw) & 0xff, (len(raw) >> 8) & 0xff,
                                 (len(raw) >> 16) & 0xff, (len(raw) >> 24) & 0xff] + raw})

    text(2, properties.get("title"))
    text(3, properties.get("subject"))
    text(4, properties.get("author"))
    text(5, properties.get("keywords"))
    text(6, properties.get("comments"))
    if properties.get("pageCount") is not None:
        v = properties["pageCount"]
        values.append({"id": 14, "type": 0x0003,
                       "bytes": [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff]})
    for pid, raw in dates:
        values.append({"id": pid, "type": 0x0040, "bytes": list(raw)})

    out = Bytes()
    u16(out, 0, 0xfffe)  # ByteOrder
    u16(out, 2, 0)  # Version
    out.pad_to(8)
    out.pad_to(24)  # SystemIdentifier and CLSID
    u32(out, 24, 1)  # NumPropertySets
    # FMTID_SummaryInformation
    out.write(28, [0xe0, 0x85, 0x9f, 0xf2, 0xf9, 0x4f, 0x68, 0x10, 0xab, 0x91, 0x08, 0x00,
                   0x2b, 0x27, 0xb3, 0xd9])
    u32(out, 44, 48)  # Offset0
    header = 8 + 8 * len(values)
    size = header
    for value in values:
        size += 8 + len(value["bytes"])
    size = -(-size // 4) * 4
    u32(out, 48, size)
    u32(out, 52, len(values))
    offset = header
    for k, value in enumerate(values):
        u32(out, 56 + 8 * k, value["id"])
        u32(out, 60 + 8 * k, offset)
        offset += 8 + len(value["bytes"])
    at = 48 + header
    for value in values:
        u16(out, at, value["type"])
        u16(out, at + 2, 0)
        out.write(at + 4, value["bytes"])
        at += 8 + len(value["bytes"])
    out.pad_to(48 + size)
    return out.to_bytes()


def build_doc(body=None, stories=(), sections=None, properties=None, dates=(), fonts=None,
              styles=(), pictures=(), compressed=False, pieces=None, dop_pages=None,
              facing_pages=False, encrypted=False, table0=False, stream_order=None,
              macro_storage=False, macro_bytes=None, object_storage=False, pad_word=None,
              cycle_at=None, filler=0, broken_header=False, no_word_document=False):
    """A small, valid Word 97-2003 file, written as readers/doc/docFixture.ts writes one. Every
    byte of it is written here; nothing in it comes from `cfb` (the owner's answer 13.17)."""
    body = body if body is not None else [{"text": "Hello"}]
    sections = sections if sections is not None else [{}]
    pictures = list(pictures)
    width = 1 if compressed else 2

    # The Data stream: every picture in turn, each at the position the text names.
    data = Bytes()
    picture_positions = []
    for picture in pictures:
        picture_positions.append(len(data))
        data.push_all(picture_record(picture))

    all_chars = []
    all_runs = []
    all_paras = []
    cursor = {"picture": 0}

    def add_paragraphs(paragraphs):
        starts = []
        first = len(all_chars)
        for paragraph in paragraphs:
            written = _paragraph_chars(paragraph, picture_positions, cursor["picture"])
            cursor["picture"] = written["pictures"]
            para_index = len(all_paras)
            all_paras.append(written["para"])
            starts.append(len(all_chars))
            run_base = len(all_runs)
            all_runs.extend(written["runs"])
            for char in written["chars"]:
                all_chars.append({"code": char["code"], "run": char["run"] + run_base,
                                  "para": para_index})
        return {"starts": starts, "length": len(all_chars) - first}

    body_starts = add_paragraphs(body)["starts"]
    ccp_text = len(all_chars)
    add_paragraphs([{"text": ""}] * 6)  # the six separator stories, each one mark
    story_bounds = []
    at = 0
    for _ in range(6):
        story_bounds.append(at)
        at += 1
    story_count = max(len(stories), len(sections) * 6)
    for index in range(story_count):
        story_bounds.append(at)
        story = stories[index] if index < len(stories) else None
        if story:
            at += add_paragraphs(story)["length"]
    story_bounds.append(at)  # the second-to-last CP ends the last story
    story_bounds.append(at)  # the last CP is undefined and ignored
    ccp_hdd = at
    if ccp_hdd > 0:
        # The extra character the last CP of the piece table covers when a subdocument exists.
        all_paras.append({"istd": 0, "prls": []})
        all_runs.append({"prls": []})
        all_chars.append({"code": 0x0d, "run": len(all_runs) - 1, "para": len(all_paras) - 1})

    # The pieces: the text is split at paragraph boundaries only.
    piece_count = max(1, min(pieces if pieces is not None else 1, len(body_starts)))
    piece_starts = []
    for k in range(piece_count):
        index = (k * len(body_starts)) // piece_count
        piece_starts.append(body_starts[index] if index < len(body_starts) else 0)
    piece_starts.append(len(all_chars))
    text_bytes = DOC_TEXT_AT + len(all_chars) * width

    word = Bytes()
    word.pad_to(DOC_TEXT_AT)
    for cp, char in enumerate(all_chars):
        code = char["code"]
        at = DOC_TEXT_AT + cp * width
        if compressed:
            if code > 0xff:
                raise ValueError("a compressed piece cannot hold U+%X" % code)
            word.set(at, code)
        else:
            u16(word, at, code)

    # The character and paragraph ranges, in stream order.
    run_start = {}
    para_start = {}
    for cp, char in enumerate(all_chars):
        if char["run"] not in run_start:
            run_start[char["run"]] = cp
        if char["para"] not in para_start:
            para_start[char["para"]] = cp

    def offset_at(cp):
        return DOC_TEXT_AT + cp * width

    sorted_runs = sorted(run_start)
    char_ranges = []
    for k, run in enumerate(sorted_runs):
        following = sorted_runs[k + 1] if k + 1 < len(sorted_runs) else None
        char_ranges.append({
            "from": offset_at(run_start[run]),
            "to": offset_at(run_start[following]) if following is not None else text_bytes,
            "prls": all_runs[run]["prls"],
        })
    sorted_paras = sorted(para_start)
    para_ranges = []
    for k, para in enumerate(sorted_paras):
        following = sorted_paras[k + 1] if k + 1 < len(sorted_paras) else None
        para_ranges.append({
            "from": offset_at(para_start[para]),
            "to": offset_at(para_start[following]) if following is not None else text_bytes,
            "istd": all_paras[para]["istd"], "prls": all_paras[para]["prls"],
        })

    chpx_size = lambda r: 1 + len(r["prls"]) + ((1 + len(r["prls"])) % 2)
    chpx_pages = _pack(char_ranges,
                       lambda count: 4 * (count + 1) + count + (4 * (count + 1) + count) % 2,
                       chpx_size, 0x65)
    papx_size = lambda r: (2 + len(r["prls"])) + (2 if (2 + len(r["prls"])) % 2 == 0 else 1)
    papx_pages = _pack(para_ranges,
                       lambda count: 4 * (count + 1) + 13 * count + (4 * (count + 1) + 13 * count) % 2,
                       papx_size, 0x1d)

    # The pages sit in the WordDocument stream after the text, each on a 512-byte boundary.
    page_at = -(-text_bytes // DOC_SECTOR) * DOC_SECTOR
    chpx_offsets = []
    for page in chpx_pages:
        chpx_offsets.append(page_at)
        word.write(page_at, _chpx_fkp(page))
        page_at += DOC_SECTOR
    papx_offsets = []
    for page in papx_pages:
        papx_offsets.append(page_at)
        word.write(page_at, _papx_fkp(page))
        page_at += DOC_SECTOR

    # The Sepx of every section, after the pages.
    sepx_offsets = []
    for section in sections:
        prls = []
        for key, sprm in (("width", "sXaPage"), ("height", "sYaPage")):
            if section.get(key) is not None:
                v = section[key]
                prls += prl(DOC_SPRM[sprm], [v & 0xff, (v >> 8) & 0xff])
        if section.get("orientation") is not None:
            prls += prl(DOC_SPRM["sBOrientation"], [2 if section["orientation"] == "landscape" else 1])
        for key, sprm in (("marginLeft", "sDxaLeft"), ("marginRight", "sDxaRight"),
                          ("marginTop", "sDyaTop"), ("marginBottom", "sDyaBottom")):
            if section.get(key) is not None:
                v = section[key]
                prls += prl(DOC_SPRM[sprm], [v & 0xff, (v >> 8) & 0xff])
        if section.get("titlePage"):
            prls += prl(DOC_SPRM["sFTitlePage"], [1])
        if section.get("breakKind") is not None:
            prls += prl(DOC_SPRM["sBkc"], [section["breakKind"]])
        sepx_offsets.append(page_at)
        u16(word, page_at, len(prls))
        word.write(page_at + 2, prls)
        page_at += 2 + len(prls)
    if pad_word is not None:
        word.pad_to(pad_word)
    cb_mac = min(len(word), page_at)

    # The table stream.
    table = Bytes()

    def place(raw):
        fc = len(table)
        table.write(fc, raw)
        table.pad_to(-(-len(table) // 4) * 4)
        return {"fc": fc, "lcb": len(raw)}

    stshf = place(_style_sheet(styles))
    sttbf_ffn = place(_font_table(fonts if fonts is not None else ["Times New Roman"]))
    dop_range = place(_dop(dop_pages, facing_pages))

    # The Clx: a Pcdt holding the PlcPcd (2.9.38, 2.9.178, 2.8.35).
    clx = Bytes()
    clx.set(0, 0x02)
    u32(clx, 1, 4 + 12 * (len(piece_starts) - 1))
    for k, start in enumerate(piece_starts):
        u32(clx, 5 + 4 * k, start)
    pcd_at = 5 + 4 * len(piece_starts)
    for k in range(len(piece_starts) - 1):
        offset = DOC_TEXT_AT + piece_starts[k] * width
        # FcCompressed: the offset in its low 30 bits, and bit 30 when the piece is compressed.
        fc = offset * 2 + 0x40000000 if compressed else offset
        u16(clx, pcd_at + 8 * k, 0)
        u32(clx, pcd_at + 8 * k + 2, fc)
        u16(clx, pcd_at + 8 * k + 6, 0)
    clx_range = place(clx.to_bytes())

    def plc_bte(pages, page_offsets):
        out = Bytes()
        starts = [page[0]["from"] for page in pages]
        last = pages[-1][-1]["to"]
        for k, value in enumerate(starts + [last]):
            u32(out, 4 * k, value)
        for k, offset in enumerate(page_offsets):
            u32(out, 4 * (len(pages) + 1) + 4 * k, offset // DOC_SECTOR)
        return out.to_bytes()

    plcf_bte_chpx = place(plc_bte(chpx_pages, chpx_offsets))
    plcf_bte_papx = place(plc_bte(papx_pages, papx_offsets))

    # The PlcfSed: where each section begins, and a Sed for each (2.8.26).
    section_starts = [0]
    ends = [index for index, paragraph in enumerate(body) if paragraph.get("sectionEnd")]
    for k in range(1, len(sections)):
        index = ends[k - 1] if k - 1 < len(ends) else None
        if index is None:
            section_starts.append(ccp_text)
        else:
            section_starts.append(body_starts[index + 1] if index + 1 < len(body_starts) else ccp_text)
    sed = Bytes()
    for k, value in enumerate(section_starts + [ccp_text]):
        u32(sed, 4 * k, value)
    for k in range(len(sections)):
        at = 4 * (len(sections) + 1) + 12 * k
        u16(sed, at, 0)  # Sed.fn
        u32(sed, at + 2, sepx_offsets[k])  # Sed.fcSepx
        u16(sed, at + 6, 0)  # Sed.fnMpr
        u32(sed, at + 8, 0)  # Sed.fcMpr
    plcf_sed = place(sed.to_bytes())

    # The Plcfhdd: the story bounds (2.8.22).
    hdd = Bytes()
    for k, bound in enumerate(story_bounds):
        u32(hdd, 4 * k, bound)
    plcf_hdd = place(hdd.to_bytes())

    # The FIB (2.5): FibBase, FibRgW97, FibRgLw97 and FibRgFcLcb97.
    fib = Bytes()
    u16(fib, 0x00, 0xa5ec)
    u16(fib, 0x02, 0x00c1)
    u16(fib, 0x0a, (0x0100 if encrypted else 0) | (0 if table0 else 0x0200) | 0x1000)
    u16(fib, 0x0c, 0x00bf)
    u16(fib, 0x20, 0x000e)
    u16(fib, 0x3e, 0x0016)
    u32(fib, 0x40, cb_mac)
    u32(fib, 0x4c, ccp_text)
    u32(fib, 0x50, 0)  # ccpFtn
    u32(fib, 0x54, ccp_hdd)
    u16(fib, 0x98, 0x005d)

    def pair(index, rng):
        u32(fib, 0x9a + 8 * index, rng["fc"])
        u32(fib, 0x9a + 8 * index + 4, rng["lcb"])

    # The pair indexes of FibRgFcLcb97 ([MS-DOC] 2.5.6).
    pair(1, stshf)
    pair(6, plcf_sed)
    pair(11, plcf_hdd)
    pair(12, plcf_bte_chpx)
    pair(13, plcf_bte_papx)
    pair(15, sttbf_ffn)
    pair(31, dop_range)
    pair(33, clx_range)
    word.write(0, fib.to_bytes())

    table_name = "0Table" if table0 else "1Table"
    streams = [
        {"name": "WordDocument", "data": word.to_bytes()},
        {"name": table_name, "data": table.to_bytes()},
        {"name": "Data", "data": data.to_bytes()},
        {"name": "\u0005SummaryInformation",
         "data": summary_information(properties or {}, dates)},
    ]
    if macro_storage:
        streams.append({"name": "VBA", "data": macro_bytes if macro_bytes is not None
                        else bytes([0xde, 0xad, 0xbe, 0xef])})
    if no_word_document:
        streams = [s for s in streams if s["name"] != "WordDocument"]
    if stream_order is not None:
        def order_of(stream):
            return stream_order.index(stream["name"]) if stream["name"] in stream_order else -1
        streams = sorted(streams, key=order_of)
    storages = []
    if macro_storage:
        storages += ["Macros", "_VBA_PROJECT_CUR"]
    if object_storage:
        storages.append("ObjectPool")
    return build_container(streams, storages=storages, filler=filler, cycle_at=cycle_at,
                           broken_header=broken_header)


def matrix_container(streams):
    """The Compound File container the misnamed matrix's own fixture writes
    (intake/misnamedFiles.fixture.ts): the FAT sectors first, then the mini FAT, the directory,
    the mini stream and the big streams, and every directory entry a leaf of the root."""
    big = [s for s in streams if len(s["data"]) >= CFB_MINI_CUTOFF]
    small = [s for s in streams if 0 < len(s["data"]) < CFB_MINI_CUTOFF]
    mini_length = sum(-(-len(s["data"]) // CFB_MINI_SECTOR) * CFB_MINI_SECTOR for s in small)
    mini_bytes = bytearray(mini_length)
    mini_first = {}
    mini_at = 0
    for s in small:
        mini_first[s["name"]] = mini_at // CFB_MINI_SECTOR
        mini_bytes[mini_at:mini_at + len(s["data"])] = s["data"]
        mini_at += -(-len(s["data"]) // CFB_MINI_SECTOR) * CFB_MINI_SECTOR

    def sectors_of(length):
        return max(1, -(-length // CFB_SECTOR))

    mini_fat_entries = mini_length // CFB_MINI_SECTOR
    mini_fat_sectors = -(-mini_fat_entries // (CFB_SECTOR // 4)) if mini_fat_entries > 0 else 0
    directory_sectors = -(-(1 + len(streams)) // (CFB_SECTOR // 128))
    mini_stream_sectors = -(-mini_length // CFB_SECTOR)
    big_sectors = sum(sectors_of(len(s["data"])) for s in big)
    fat_sectors = 1
    while True:
        total = fat_sectors + mini_fat_sectors + directory_sectors + mini_stream_sectors + big_sectors
        if -(-total // (CFB_SECTOR // 4)) <= fat_sectors:
            break
        fat_sectors = -(-total // (CFB_SECTOR // 4))
    total = fat_sectors + mini_fat_sectors + directory_sectors + mini_stream_sectors + big_sectors
    out = bytearray(CFB_SECTOR + total * CFB_SECTOR)
    mini_fat_start = fat_sectors
    directory_start = mini_fat_start + mini_fat_sectors
    mini_stream_start = directory_start + directory_sectors
    big_start = mini_stream_start + mini_stream_sectors
    out[0:8] = bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    _b_u16(out, 0x18, 0x003e)
    _b_u16(out, 0x1a, 0x0003)
    _b_u16(out, 0x1c, 0xfffe)
    _b_u16(out, 0x1e, 9)
    _b_u16(out, 0x20, 6)
    _b_u32(out, 0x2c, fat_sectors)
    _b_u32(out, 0x30, directory_start)
    _b_u32(out, 0x38, CFB_MINI_CUTOFF)
    _b_u32(out, 0x3c, mini_fat_start if mini_fat_sectors > 0 else CFB_END_OF_CHAIN)
    _b_u32(out, 0x40, mini_fat_sectors)
    _b_u32(out, 0x44, CFB_END_OF_CHAIN)
    _b_u32(out, 0x48, 0)
    for index in range(109):
        _b_u32(out, 0x4c + 4 * index, index if index < fat_sectors else CFB_FREE_SECTOR)

    fat = [CFB_FREE_SECTOR] * total
    for index in range(fat_sectors):
        fat[index] = CFB_FAT_SECTOR

    def chain(start, count):
        for index in range(count):
            fat[start + index] = CFB_END_OF_CHAIN if index == count - 1 else start + index + 1

    chain(mini_fat_start, mini_fat_sectors)
    chain(directory_start, directory_sectors)
    chain(mini_stream_start, mini_stream_sectors)
    first = {}
    at = big_start
    for s in big:
        count = sectors_of(len(s["data"]))
        first[s["name"]] = at
        chain(at, count)
        at += count
    for index in range(total):
        fat_sector = index // (CFB_SECTOR // 4)
        _b_u32(out, CFB_SECTOR + fat_sector * CFB_SECTOR + 4 * (index % (CFB_SECTOR // 4)), fat[index])

    mini_index = 0
    for s in small:
        count = -(-len(s["data"]) // CFB_MINI_SECTOR)
        for index in range(count):
            entry = mini_index + index
            _b_u32(out, CFB_SECTOR + (mini_fat_start + entry // (CFB_SECTOR // 4)) * CFB_SECTOR
                   + 4 * (entry % (CFB_SECTOR // 4)),
                   CFB_END_OF_CHAIN if index == count - 1 else entry + 1)
        mini_index += count

    def entry(index, name, type_, sector_id, size):
        start = CFB_SECTOR + (directory_start + index // 4) * CFB_SECTOR + 128 * (index % 4)
        for character in range(min(len(name), 31)):
            _b_u16(out, start + 2 * character, ord(name[character]))
        _b_u16(out, start + 0x40, (min(len(name), 31) + 1) * 2)
        out[start + 0x42] = type_
        out[start + 0x43] = 1
        _b_u32(out, start + 0x44, CFB_FREE_SECTOR)
        _b_u32(out, start + 0x48, CFB_FREE_SECTOR)
        _b_u32(out, start + 0x4c, CFB_FREE_SECTOR)
        _b_u32(out, start + 0x74, sector_id)
        _b_u32(out, start + 0x78, size)
        _b_u32(out, start + 0x7c, 0)

    entry(0, "Root Entry", 5,
          mini_stream_start if mini_stream_sectors > 0 else CFB_END_OF_CHAIN, mini_length)
    for index, s in enumerate(streams):
        n = len(s["data"])
        sector_id = (CFB_END_OF_CHAIN if n == 0
                     else first[s["name"]] if n >= CFB_MINI_CUTOFF else mini_first[s["name"]])
        entry(index + 1, s["name"], 2, sector_id, n)
    for s in big:
        start = CFB_SECTOR + first[s["name"]] * CFB_SECTOR
        out[start:start + len(s["data"])] = s["data"]
    if mini_length > 0:
        start = CFB_SECTOR + mini_stream_start * CFB_SECTOR
        out[start:start + mini_length] = mini_bytes
    return bytes(out)


def matrix_zip(entries):
    """The zip the misnamed matrix's own fixture writes: every entry stored."""
    return fixture_zip([{"name": name, "data": data, "method": 0} for name, data in entries])


def matrix_word_document(length=8192):
    out = bytearray([0x41]) * length
    out[0] = 0xec
    out[1] = 0xa5
    return bytes(out)


MATRIX_RTF = b"{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\pard Hello\\par}"
MATRIX_RTF_BIN = b"{\\rtf1\\ansi{\\pict\\bin22 " + b"\x00" * 22 + b"}}"
MATRIX_CONTENT = ('<?xml version="1.0"?><office:document-content '
                  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0">'
                  '<office:body><office:text><text:p '
                  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">Hello</text:p>'
                  '</office:text></office:body></office:document-content>')
MATRIX_WORD_DOCUMENT = ('<?xml version="1.0"?><w:document '
                        'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                        '<w:body/></w:document>')
MATRIX_ODT = matrix_zip([
    ("mimetype", ODT_TYPE),
    ("META-INF/manifest.xml", '<?xml version="1.0"?><manifest:manifest '
     'xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>'),
    ("content.xml", MATRIX_CONTENT),
])
MATRIX_DOC = matrix_container([
    {"name": "WordDocument", "data": matrix_word_document()},
    {"name": "1Table", "data": bytes([0x42]) * 8192},
])
MATRIX_HYBRID = matrix_zip([("mimetype", ODT_TYPE), ("word/document.xml", MATRIX_WORD_DOCUMENT)])
MATRIX_NO_WORD = matrix_container([{"name": "Workbook", "data": bytes([0x43]) * 8192}])


# ---- the pairs of the three formats (docs/STAGE13_PLAN.md section 9) ----

# The messages the pairs expect, written as model/messages.ts writes them (the owner's answers
# 13.18, 13.19 and 13.20; the SPEC section 8 wording of the refusals).
MSG_COMPARES = ("It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, "
                "images (PNG, JPG, WEBP) and SVG files.")
MSG_UNSUPPORTED_KIND = "DiffDoc doesn't support this kind of file. " + MSG_COMPARES
MSG_ODT_PASSWORD = ("This ODT file is password-protected, so DiffDoc can't open it. "
                    "Remove the password and try again.")
MSG_DOC_PASSWORD = ("This DOC file is password-protected, so DiffDoc can't open it. "
                    "Remove the password and try again.")

# The limits the safety pairs cross (model/limits.ts).
LIMIT_ZIP_UNPACKED = 200_000_000
LIMIT_ZIP_ENTRIES = 2_000
LIMIT_XML_DEPTH = 256
LIMIT_CFB_ENTRIES = 2_000

# The marker files the three harmless payloads would create if anything ever ran them
# (docs/STAGE13_PLAN.md section 5). Nothing else is in the payloads.
MARKER_ODT = "/tmp/diffdoc-was-run-s13h-unsafe50"
MARKER_RTF = "/tmp/diffdoc-was-run-s13h-unsafe54"
MARKER_DOC = "/tmp/diffdoc-was-run-s13h-unsafe60"


def msg_unsupported_format(extension):
    return "DiffDoc doesn't support .%s files. %s" % (extension, MSG_COMPARES)


def doc_row(*cells):
    """One table row of a DOC file: every cell but the last ends a cell, the last ends the row."""
    last = cells[-1] if cells else ""
    out = [{"text": c, "inTable": True, "cellEnd": True} for c in cells[:-1]]
    out.append({"text": last, "inTable": True, "rowEnd": True})
    return out


TIMELINE_OLD = "The first release is planned for March, followed by a review in April."
TIMELINE_NEW = TIMELINE_OLD.replace("March", "May")


def gen_odt():
    """The ODT pairs of docs/STAGE13_PLAN.md section 9 (Stage 13 Part H, 13.9)."""
    cat = "ODT"
    h = lambda t: '<text:h text:outline-level="1">%s</text:h>' % t
    p = lambda t: "<text:p>%s</text:p>" % t
    bold_style = ('<style:style style:name="T1" style:family="text">'
                  '<style:text-properties fo:font-weight="bold"/></style:style>')
    cell = lambda t: "<table:table-cell>%s</table:table-cell>" % p(t)
    row = lambda *cells: "<table:table-row>%s</table:table-row>" % "".join(cell(c) for c in cells)
    table = lambda rows: '<table:table table:name="Table1">%s</table:table>' % "".join(
        row(*r) for r in rows)
    item = lambda t: "<text:list-item>%s</text:list-item>" % p(t)

    def master(header=None, footer=None, landscape=False):
        if landscape:
            layout = ('<style:page-layout style:name="pm1">'
                      '<style:page-layout-properties fo:page-width="29.7cm" fo:page-height="21cm" '
                      'style:print-orientation="landscape"/></style:page-layout>')
        else:
            layout = ('<style:page-layout style:name="pm1">'
                      '<style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" '
                      'style:print-orientation="portrait"/></style:page-layout>')
        out = layout + '<style:master-page style:name="Standard" style:page-layout-name="pm1">'
        if header is not None:
            out += "<style:header>%s</style:header>" % p(header)
        if footer is not None:
            out += "<style:footer>%s</style:footer>" % p(footer)
        return out + "</style:master-page>"

    def frame(name):
        return ('<text:p><draw:frame draw:name="Picture 1" text:anchor-type="as-char" '
                'svg:width="2cm" svg:height="1cm">'
                '<draw:image xlink:href="Pictures/%s" xlink:type="simple" xlink:show="embed" '
                'xlink:actuate="onLoad"/></draw:frame></text:p>') % name

    # ---- find-it -----------------------------------------------------------
    emit("odt-01-text-edited", cat, "Text edited", "Baseline", "find-it",
         ("old.odt", build_odt(body=h("2. Timeline") + p(TIMELINE_OLD))),
         ("new.odt", build_odt(body=h("2. Timeline") + p(TIMELINE_NEW))),
         {"changes": [change("Text changed", "Text", 'Under "2. Timeline"',
                             oldValue=TIMELINE_OLD, newValue=TIMELINE_NEW,
                             wordsRemoved=["March"], wordsAdded=["May"])]},
         notes=["No page breaks, so the page is not known and the heading form is used "
                "(SPEC section 5)."])

    emit("odt-02-heading-changed", cat, "Heading changed", "Headings", "find-it",
         ("old.odt", build_odt(body=h("2. Timeline") + p(TIMELINE_OLD))),
         ("new.odt", build_odt(body=h("2. Timetable") + p(TIMELINE_OLD))),
         {"changes": [change("Heading changed", "Text", "Start of document",
                             oldValue="2. Timeline", newValue="2. Timetable",
                             wordsRemoved=["Timeline"], wordsAdded=["Timetable"])]},
         notes=["The heading is the first block of the file, so its place is the start of the "
                "document. The paragraph under it is the same in both files."])

    emit("odt-03-paragraph-added", cat, "Paragraph added", "Structure", "find-it",
         ("old.odt", build_odt(body=h("1. Introduction") + p("First") + p("Second"))),
         ("new.odt", build_odt(body=h("1. Introduction") + p("First") + p("Second") + p("Third"))),
         {"changes": [change("Paragraph added", "Text", 'Under "1. Introduction"',
                             newValue="Third")]})

    emit("odt-04-paragraph-moved", cat, "Paragraph moved", "Move detection", "find-it",
         ("old.odt", build_odt(body=p("Alpha") + p("Beta") + p("Gamma"))),
         ("new.odt", build_odt(body=p("Beta") + p("Gamma") + p("Alpha"))),
         {"changes": [change("Paragraph moved", "Text", "Start of document",
                             oldLocation="Start of document", newLocation="Start of document",
                             oldValue="Alpha", newValue="Alpha")]},
         notes=["Alpha moves from the first place to the last; Beta and Gamma keep their order, "
                "so Alpha is the one paragraph that moved.",
                "A move is Modified, with the old and the new place linked, never an add plus a "
                "remove (locked decision 1). No heading and no page break, so both places read "
                "\"Start of document\" (SPEC section 5)."])

    emit("odt-05-bold-added", cat, "Formatting only", "Formatting", "find-it",
         ("old.odt", build_odt(body=p("Hello world"))),
         ("new.odt", build_odt(content_styles=bold_style,
                               body='<text:p>Hello <text:span text:style-name="T1">world</text:span></text:p>')),
         {"changes": [change("Formatting changed", "Formatting", "Start of document",
                             property="bold", text="world",
                             oldValue="Hello world", newValue="Hello world")]},
         notes=["The word 'world' turns bold. Nothing else changes, so the card is Minor and is "
                "what the formatting-only switch hides (NAV-7)."])

    emit("odt-06-heading-became-paragraph", cat, "Heading became a paragraph", "Style change",
         "find-it",
         ("old.odt", build_odt(body=h("Title"))),
         ("new.odt", build_odt(body=p("Title"))),
         {"changes": [change("Style changed", "Formatting", "Start of document",
                             oldValue="Title", newValue="Title",
                             oldStyle="Heading 1", newStyle="Paragraph")]})

    rows = [("Quarter", "Sales"), ("Q1", "1,100"), ("Q2", "13,200")]
    rows_edit = [r[:] for r in rows]
    rows_edit[2] = ("Q2", "13,750")
    emit("odt-07-table-row-changed", cat, "Table row edited", "Tables", "find-it",
         ("old.odt", build_odt(body=table(rows))),
         ("new.odt", build_odt(body=table(rows_edit))),
         {"changes": [change("Table row changed", "Table", "Table 1, row 3",
                             oldValue="Q2 | 13,200", newValue="Q2 | 13,750",
                             cells=[{"column": 2, "header": "Sales",
                                     "oldValue": "13,200", "newValue": "13,750"}])]},
         notes=["Rows are counted from the top of the table, header row included."])

    emit("odt-08-table-row-added", cat, "Table row added", "Tables", "find-it",
         ("old.odt", build_odt(body=table(rows))),
         ("new.odt", build_odt(body=table(rows + [("Q3", "15,000")]))),
         {"changes": [change("Table row added", "Table", "Table 1, row 4",
                             newValue="Q3 | 15,000")]},
         notes=["Rows are counted from the top of the table, header row included."])

    body = p("The body is the same.")
    emit("odt-09-header-edited", cat, "Header edited", "Headers", "find-it",
         ("old.odt", build_odt(master_styles=master("Acme Corp | Draft", "Page 1"), body=body)),
         ("new.odt", build_odt(master_styles=master("Acme Corp | Final", "Page 1"), body=body)),
         {"changes": [change("Header changed", "Text", "Header",
                             oldValue="Acme Corp | Draft", newValue="Acme Corp | Final")]},
         notes=["The header is the master page's own band, apart from the body. No page breaks, "
                "so the location is plain \"Header\" (SPEC section 5)."])

    emit("odt-10-footer-edited", cat, "Footer edited", "Footers", "find-it",
         ("old.odt", build_odt(master_styles=master("Acme Corp | Draft", "Page 1"), body=body)),
         ("new.odt", build_odt(master_styles=master("Acme Corp | Draft", "Page 1 of 2"), body=body)),
         {"changes": [change("Footer changed", "Text", "Footer",
                             oldValue="Page 1", newValue="Page 1 of 2")]},
         notes=["The footer is the master page's own band, apart from the body."])

    emit("odt-11-image-added", cat, "Image added", "Images", "find-it",
         ("old.odt", build_odt(body=p("Photos"))),
         ("new.odt", build_odt(body=p("Photos") + frame("pic.png"),
                               pictures=[{"name": "pic.png", "data": png_bytes(CHART_A)}])),
         {"changes": [change("Image added", "Image", "Start of document")]},
         notes=["The new file has a picture in a frame right after the first paragraph. The text "
                "is the same."])

    emit("odt-12-image-swapped", cat, "Image swapped", "Images", "find-it",
         ("old.odt", build_odt(body=p("Photos") + frame("pic.png"),
                               pictures=[{"name": "pic.png", "data": png_bytes(CHART_A)}])),
         ("new.odt", build_odt(body=p("Photos") + frame("pic.png"),
                               pictures=[{"name": "pic.png", "data": png_bytes(CHART_B)}])),
         {"changes": [change("Image changed", "Image", "Start of document")]},
         notes=["Same position and same display size, different picture."])

    meta = lambda title, author: "<dc:title>%s</dc:title><dc:creator>%s</dc:creator>" % (title, author)
    emit("odt-13-properties", cat, "Document properties", "Document properties", "find-it",
         ("old.odt", build_odt(meta=meta("Visitor centre plan", "Ann Lee"), body=p("Same words"))),
         ("new.odt", build_odt(meta=meta("Visitor centre plan, second draft", "Bo Chan"),
                               body=p("Same words"))),
         {"changes": [
             change("Document property changed", "Metadata", "Whole file", property="title",
                    oldValue="Visitor centre plan", newValue="Visitor centre plan, second draft"),
             change("Document property changed", "Metadata", "Whole file", property="author",
                    oldValue="Ann Lee", newValue="Bo Chan")]},
         notes=["Same body. Only the title and the author (dc:creator) differ: one Document "
                "property changed per property, at Whole file (SPEC 3.7, Stage 4 decisions 34 "
                "and 41)."],
         decisions=["Stage 4 decisions 34, 41"])

    emit("odt-14-page-layout", cat, "Page layout changed", "Page layout", "find-it",
         ("old.odt", build_odt(master_styles=master("Acme Corp", "Page 1"), body=p("Same words"))),
         ("new.odt", build_odt(master_styles=master("Acme Corp", "Page 1", landscape=True),
                               body=p("Same words"))),
         {"changes": [change("Page layout changed", "Page", "Section 1",
                             oldValue="Portrait", newValue="Landscape")]},
         notes=["The master page's page layout turns from A4 portrait to A4 landscape. The card "
                "names only what changed: the orientation, not the size."])

    risks_old = "The glass panels arrive in March."
    risks_new = "The glass panels arrive in April."
    list_body = lambda second: (h("3. Risks")
                                + "<text:list>%s%s</text:list>"
                                % (item("The main risk is a late delivery."), item(second)))
    emit("odt-15-list-item-changed", cat, "List item changed", "Lists", "find-it",
         ("old.odt", build_odt(body=list_body(risks_old))),
         ("new.odt", build_odt(body=list_body(risks_new))),
         {"changes": [change("List item changed", "Text", 'Under "3. Risks"',
                             oldValue=risks_old, newValue=risks_new,
                             wordsRemoved=["March"], wordsAdded=["April"])]},
         notes=["The second item of the list changes one word; the first item and the heading "
                "are the same."])

    # ---- leave-alone -------------------------------------------------------
    parts = dict(
        content_styles=bold_style,
        body=(h("1. Introduction") + p("First")
              + '<text:p>Hello <text:span text:style-name="T1">world</text:span></text:p>'
              + "<text:list>%s</text:list>" % item("Item")
              + table([("Cell",)])),
        master_styles=master("Acme Corp", "Page 1"),
    )
    emit("odt-16-same-content-new-zip", cat, "The same parts packed again", "Leave it alone",
         "leave-alone",
         ("old.odt", build_odt(**parts)),
         ("new.odt", build_odt(**parts, reverse=True, stored=True)),
         {},
         notes=["The same parts, packed again in another order and stored instead of deflated. "
                "A zip is only how the parts are carried, so nothing changed."])

    def master_fields(shown, total):
        return ('<style:page-layout style:name="pm1">'
                '<style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" '
                'style:print-orientation="portrait"/></style:page-layout>'
                '<style:master-page style:name="Standard" style:page-layout-name="pm1">'
                '<style:footer><text:p>Page <text:page-number>%s</text:page-number> of '
                '<text:page-count>%s</text:page-count></text:p></style:footer>'
                '</style:master-page>') % (shown, total)

    emit("odt-17-footer-page-numbers", cat, "Footer page numbers", "Leave it alone", "leave-alone",
         ("old.odt", build_odt(master_styles=master_fields("1", "3"), body=body)),
         ("new.odt", build_odt(master_styles=master_fields("3", "3"), body=body)),
         {},
         notes=["The footer holds two page fields. The only difference is the number the first "
                "one shows (1 in old, 3 in new): the page numbers simply count up, so this is "
                "not a change (SPEC 3.6)."],
         decisions=["OQ-8"])

    dated = lambda when: ("<dc:title>Visitor centre plan</dc:title><dc:creator>Ann Lee</dc:creator>"
                         "<meta:creation-date>%s</meta:creation-date><dc:date>%s</dc:date>"
                         % (when, when))
    emit("odt-18-properties-ignored", cat, "Properties that are not compared", "Leave it alone",
         "leave-alone",
         ("old.odt", build_odt(meta=dated("2026-01-01T00:00:00Z"), body=p("Same words"))),
         ("new.odt", build_odt(meta=dated("2026-03-15T09:30:00Z"), body=p("Same words"))),
         {},
         notes=["Same body, title and author. Only the creation date and the modification date "
                "differ, which are never compared (Stage 4 decision 41)."],
         decisions=["Stage 4 decision 41"])


def gen_rtf():
    """The RTF pairs of docs/STAGE13_PLAN.md section 9 (Stage 13 Part H, 13.9)."""
    cat = "RTF"
    p = lambda t: "\\pard\\plain %s\\par" % t
    h = lambda t: "\\pard\\plain\\s1 %s\\par" % t
    bands = lambda header, footer: ("{\\header \\pard\\plain %s\\par}{\\footer \\pard\\plain %s\\par}"
                                    % (header, footer))
    row = lambda *cells: ("\\pard\\plain\\trowd\\cellx2000\\cellx4000\\intbl %s\\cell\\row"
                          % "\\cell ".join(cells))
    pict = lambda data: ("\\pard\\plain{\\pict\\pngblip\\picwgoal1440\\pichgoal720 %s}\\par"
                         % data.hex())

    # ---- find-it -----------------------------------------------------------
    emit("rtf-01-text-edited", cat, "Text edited", "Baseline", "find-it",
         ("old.rtf", build_rtf(body=h("2. Timeline") + p(TIMELINE_OLD))),
         ("new.rtf", build_rtf(body=h("2. Timeline") + p(TIMELINE_NEW))),
         {"changes": [change("Text changed", "Text", 'Under "2. Timeline"',
                             oldValue=TIMELINE_OLD, newValue=TIMELINE_NEW,
                             wordsRemoved=["March"], wordsAdded=["May"])]},
         notes=["No page breaks, so the page is not known and the heading form is used "
                "(SPEC section 5)."])

    emit("rtf-02-bold-added", cat, "Formatting only", "Formatting", "find-it",
         ("old.rtf", build_rtf(body=p("Hello world"))),
         ("new.rtf", build_rtf(body="\\pard\\plain Hello \\b world\\b0\\par")),
         {"changes": [change("Formatting changed", "Formatting", "Start of document",
                             property="bold", text="world",
                             oldValue="Hello world", newValue="Hello world")]},
         notes=["The word 'world' turns bold. Nothing else changes, so the card is Minor and is "
                "what the formatting-only switch hides (NAV-7)."])

    emit("rtf-03-paragraph-added", cat, "Paragraph added", "Structure", "find-it",
         ("old.rtf", build_rtf(body=h("1. Introduction") + p("First") + p("Second"))),
         ("new.rtf", build_rtf(body=h("1. Introduction") + p("First") + p("Second") + p("Third"))),
         {"changes": [change("Paragraph added", "Text", 'Under "1. Introduction"',
                             newValue="Third")]})

    emit("rtf-04-paragraph-moved", cat, "Paragraph moved", "Move detection", "find-it",
         ("old.rtf", build_rtf(body=p("Alpha") + p("Beta") + p("Gamma"))),
         ("new.rtf", build_rtf(body=p("Beta") + p("Gamma") + p("Alpha"))),
         {"changes": [change("Paragraph moved", "Text", "Start of document",
                             oldLocation="Start of document", newLocation="Start of document",
                             oldValue="Alpha", newValue="Alpha")]},
         notes=["Alpha moves from the first place to the last; Beta and Gamma keep their order, "
                "so Alpha is the one paragraph that moved.",
                "A move is Modified, with the old and the new place linked, never an add plus a "
                "remove (locked decision 1). No heading and no page break, so both places read "
                "\"Start of document\" (SPEC section 5)."])

    emit("rtf-05-table-row-changed", cat, "Table row edited", "Tables", "find-it",
         ("old.rtf", build_rtf(body=row("Quarter", "Sales") + row("Q1", "1,100")
                               + row("Q2", "13,200"))),
         ("new.rtf", build_rtf(body=row("Quarter", "Sales") + row("Q1", "1,100")
                               + row("Q2", "13,750"))),
         {"changes": [change("Table row changed", "Table", "Table 1, row 3",
                             oldValue="Q2 | 13,200", newValue="Q2 | 13,750",
                             cells=[{"column": 2, "header": "Sales",
                                     "oldValue": "13,200", "newValue": "13,750"}])]},
         notes=["Rows are counted from the top of the table, header row included."])

    body = p("The body is the same.")
    emit("rtf-06-header-edited", cat, "Header edited", "Headers", "find-it",
         ("old.rtf", build_rtf(body=bands("Acme Corp | Draft", "Page 1") + body)),
         ("new.rtf", build_rtf(body=bands("Acme Corp | Final", "Page 1") + body)),
         {"changes": [change("Header changed", "Text", "Header",
                             oldValue="Acme Corp | Draft", newValue="Acme Corp | Final")]},
         notes=["The header is its own destination group, apart from the body (13.6, Option A). "
                "No page breaks, so the location is plain \"Header\" (SPEC section 5)."])

    emit("rtf-07-footer-edited", cat, "Footer edited", "Footers", "find-it",
         ("old.rtf", build_rtf(body=bands("Acme Corp | Draft", "Page 1") + body)),
         ("new.rtf", build_rtf(body=bands("Acme Corp | Draft", "Page 1 of 2") + body)),
         {"changes": [change("Footer changed", "Text", "Footer",
                             oldValue="Page 1", newValue="Page 1 of 2")]},
         notes=["The footer is its own destination group, apart from the body (13.6, Option A)."])

    emit("rtf-08-image-swapped", cat, "Image swapped", "Images", "find-it",
         ("old.rtf", build_rtf(body=p("Photos") + pict(png_bytes(CHART_A)))),
         ("new.rtf", build_rtf(body=p("Photos") + pict(png_bytes(CHART_B)))),
         {"changes": [change("Image changed", "Image", "Start of document")]},
         notes=["Same position and same display size, different picture. The picture's hex is "
                "never text."])

    info = lambda title, author: "{\\info{\\title %s}{\\author %s}}" % (title, author)
    emit("rtf-09-properties", cat, "Document properties", "Document properties", "find-it",
         ("old.rtf", build_rtf(body=info("Visitor centre plan", "Ann Lee") + p("Same words"))),
         ("new.rtf", build_rtf(body=info("Visitor centre plan, second draft", "Bo Chan")
                               + p("Same words"))),
         {"changes": [
             change("Document property changed", "Metadata", "Whole file", property="title",
                    oldValue="Visitor centre plan", newValue="Visitor centre plan, second draft"),
             change("Document property changed", "Metadata", "Whole file", property="author",
                    oldValue="Ann Lee", newValue="Bo Chan")]},
         notes=["Same body. Only the title and the author of the \\info group differ: one "
                "Document property changed per property, at Whole file (SPEC 3.7, Stage 4 "
                "decisions 34 and 41)."],
         decisions=["Stage 4 decisions 34, 41"])

    a4 = "\\ansi\\ansicpg1252\\deff0\\paperw11906\\paperh16838\\margl1440"
    landscape = "\\ansi\\ansicpg1252\\deff0\\paperw16838\\paperh11906\\margl1440\\landscape"
    emit("rtf-10-page-layout", cat, "Page layout changed", "Page layout", "find-it",
         ("old.rtf", build_rtf(head=a4, body=p("Same words"))),
         ("new.rtf", build_rtf(head=landscape, body=p("Same words"))),
         {"changes": [change("Page layout changed", "Page", "Section 1",
                             oldValue="Portrait", newValue="Landscape")]},
         notes=["\\paperw and \\paperh turn the page from A4 portrait to A4 landscape. The card "
                "names only what changed: the orientation, not the size."])

    emit("rtf-11-unicode-escape", cat, "A word written two ways", "Escapes", "find-it",
         ("old.rtf", build_rtf(body="\\pard\\plain The caf\\'e9 opens at nine.\\par")),
         ("new.rtf", build_rtf(body="\\pard\\plain The caf\\u233? opens at ten.\\par")),
         {"changes": [change("Text changed", "Text", "Start of document",
                             oldValue="The caf\u00e9 opens at nine.",
                             newValue="The caf\u00e9 opens at ten.",
                             wordsRemoved=["nine"], wordsAdded=["ten"])]},
         notes=["The e-acute is written as the code-page byte \\'e9 in the old file and as the "
                "Unicode escape \\u233? in the new one: the same letter, so no card is written "
                "for it. The one real change is the word nine, which became ten."])

    # ---- leave-alone -------------------------------------------------------
    ascii_words = "The harbour bridge inspection is on Friday."
    emit("rtf-12-same-text-other-codepage", cat, "The same words in another code page",
         "Leave it alone", "leave-alone",
         ("old.rtf", build_rtf(head="\\ansi\\ansicpg1252\\deff0", body=p(ascii_words))),
         ("new.rtf", build_rtf(head="\\ansi\\ansicpg1251\\deff0", body=p(ascii_words))),
         {},
         notes=["The two files declare another code page each. Every word is ASCII, so the code "
                "page cannot change a single letter and nothing changed."])

    words = ['{\\rtf1\\ansi\\ansicpg1252\\deff0',
             '{\\fonttbl{\\f0\\fnil Arial;}}',
             '{\\stylesheet{\\s0\\ql Normal;}{\\s1\\qc\\b\\fs32 Heading 1;}}',
             '\\pard\\plain\\s1\\b\\fs32 Heading one\\par',
             '\\pard\\plain Hello \\b bold\\b0  and \\i italic\\i0  words.\\par',
             '}']
    emit("rtf-13-crlf-vs-lf", cat, "The same file with other line endings", "Leave it alone",
         "leave-alone",
         ("old.rtf", build_rtf(source="\r\n".join(words))),
         ("new.rtf", build_rtf(source="\n".join(words))),
         {},
         notes=["A carriage return and a line feed are not text in an RTF file, so the same "
                "document written with other line endings inside its source is the same "
                "document."])

    emit("rtf-14-ignorable-destination", cat, "An added ignorable destination", "Leave it alone",
         "leave-alone",
         ("old.rtf", build_rtf(body=p("Hello world"))),
         ("new.rtf", build_rtf(body="\\pard\\plain Hello world"
                               "{\\*\\madeupdestination words that are never read}\\par")),
         {},
         notes=["The new file carries one more {\\*\\...} group, a destination the reader does "
                "not know. Such a group is skipped whole, so its words never reach the text and "
                "nothing changed."])


def gen_doc():
    """The DOC pairs of docs/STAGE13_PLAN.md section 9 (Stage 13 Part H, 13.9 and 13.17)."""
    cat = "DOC"
    p = lambda t: {"text": t}
    h = lambda t: {"text": t, "style": 1}
    bands = lambda header, footer: [None, [p(header)], None, [p(footer)], None, None]

    # ---- find-it -----------------------------------------------------------
    emit("doc-01-text-edited", cat, "Text edited", "Baseline", "find-it",
         ("old.doc", build_doc(body=[h("2. Timeline"), p(TIMELINE_OLD)])),
         ("new.doc", build_doc(body=[h("2. Timeline"), p(TIMELINE_NEW)])),
         {"changes": [change("Text changed", "Text", 'Under "2. Timeline"',
                             oldValue=TIMELINE_OLD, newValue=TIMELINE_NEW,
                             wordsRemoved=["March"], wordsAdded=["May"])]},
         notes=["No page breaks, so the page is not known and the heading form is used "
                "(SPEC section 5)."])

    emit("doc-02-bold-added", cat, "Formatting only", "Formatting", "find-it",
         ("old.doc", build_doc(body=[{"runs": [{"text": "Hello world"}]}])),
         ("new.doc", build_doc(body=[{"runs": [{"text": "Hello "},
                                               {"text": "world", "bold": True}]}])),
         {"changes": [change("Formatting changed", "Formatting", "Start of document",
                             property="bold", text="world",
                             oldValue="Hello world", newValue="Hello world")]},
         notes=["The word 'world' turns bold. Nothing else changes, so the card is Minor and is "
                "what the formatting-only switch hides (NAV-7)."])

    emit("doc-03-paragraph-added", cat, "Paragraph added", "Structure", "find-it",
         ("old.doc", build_doc(body=[h("1. Introduction"), p("First"), p("Second")])),
         ("new.doc", build_doc(body=[h("1. Introduction"), p("First"), p("Second"), p("Third")])),
         {"changes": [change("Paragraph added", "Text", 'Under "1. Introduction"',
                             newValue="Third")]})

    emit("doc-04-paragraph-moved", cat, "Paragraph moved", "Move detection", "find-it",
         ("old.doc", build_doc(body=[p("Alpha"), p("Beta"), p("Gamma")])),
         ("new.doc", build_doc(body=[p("Beta"), p("Gamma"), p("Alpha")])),
         {"changes": [change("Paragraph moved", "Text", "Start of document",
                             oldLocation="Start of document", newLocation="Start of document",
                             oldValue="Alpha", newValue="Alpha")]},
         notes=["Alpha moves from the first place to the last; Beta and Gamma keep their order, "
                "so Alpha is the one paragraph that moved.",
                "A move is Modified, with the old and the new place linked, never an add plus a "
                "remove (locked decision 1). No heading and no page break, so both places read "
                "\"Start of document\" (SPEC section 5)."])

    emit("doc-05-table-row-changed", cat, "Table row edited", "Tables", "find-it",
         ("old.doc", build_doc(body=doc_row("Quarter", "Sales") + doc_row("Q1", "1,100")
                               + doc_row("Q2", "13,200"))),
         ("new.doc", build_doc(body=doc_row("Quarter", "Sales") + doc_row("Q1", "1,100")
                               + doc_row("Q2", "13,750"))),
         {"changes": [change("Table row changed", "Table", "Table 1, row 3",
                             oldValue="Q2 | 13,200", newValue="Q2 | 13,750",
                             cells=[{"column": 2, "header": "Sales",
                                     "oldValue": "13,200", "newValue": "13,750"}])]},
         notes=["Rows are counted from the top of the table, header row included."])

    body = [p("The body is the same.")]
    emit("doc-06-header-edited", cat, "Header edited", "Headers", "find-it",
         ("old.doc", build_doc(body=body, stories=bands("Acme Corp | Draft", "Page 1"))),
         ("new.doc", build_doc(body=body, stories=bands("Acme Corp | Final", "Page 1"))),
         {"changes": [change("Header changed", "Text", "Header",
                             oldValue="Acme Corp | Draft", newValue="Acme Corp | Final")]},
         notes=["The header is one of the six header and footer stories of the section, apart "
                "from the body. No page breaks, so the location is plain \"Header\" (SPEC "
                "section 5)."])

    emit("doc-07-footer-edited", cat, "Footer edited", "Footers", "find-it",
         ("old.doc", build_doc(body=body, stories=bands("Acme Corp | Draft", "Page 1"))),
         ("new.doc", build_doc(body=body, stories=bands("Acme Corp | Draft", "Page 1 of 2"))),
         {"changes": [change("Footer changed", "Text", "Footer",
                             oldValue="Page 1", newValue="Page 1 of 2")]},
         notes=["The footer is one of the six header and footer stories of the section, apart "
                "from the body."])

    picture_body = [p("Photos"), {"runs": [{"special": "picture"}]}]
    emit("doc-08-image-swapped", cat, "Image swapped", "Images", "find-it",
         ("old.doc", build_doc(body=picture_body, pictures=[png_bytes(CHART_A)])),
         ("new.doc", build_doc(body=picture_body, pictures=[png_bytes(CHART_B)])),
         {"changes": [change("Image changed", "Image", "Start of document")]},
         notes=["Same position and same display size, different picture. The picture's bytes "
                "are never text."])

    emit("doc-09-properties", cat, "Document properties", "Document properties", "find-it",
         ("old.doc", build_doc(body=[p("Same words")],
                               properties={"title": "Visitor centre plan", "author": "Ann Lee"})),
         ("new.doc", build_doc(body=[p("Same words")],
                               properties={"title": "Visitor centre plan, second draft",
                                           "author": "Bo Chan"})),
         {"changes": [
             change("Document property changed", "Metadata", "Whole file", property="title",
                    oldValue="Visitor centre plan", newValue="Visitor centre plan, second draft"),
             change("Document property changed", "Metadata", "Whole file", property="author",
                    oldValue="Ann Lee", newValue="Bo Chan")]},
         notes=["Same body. Only the title and the author of the SummaryInformation stream "
                "differ: one Document property changed per property, at Whole file (SPEC 3.7, "
                "Stage 4 decisions 34 and 41)."],
         decisions=["Stage 4 decisions 34, 41"])

    a4 = {"width": 11906, "height": 16838, "orientation": "portrait", "marginLeft": 1440}
    landscape = {"width": 16838, "height": 11906, "orientation": "landscape", "marginLeft": 1440}
    emit("doc-10-page-layout", cat, "Page layout changed", "Page layout", "find-it",
         ("old.doc", build_doc(body=[p("Same words")], sections=[a4])),
         ("new.doc", build_doc(body=[p("Same words")], sections=[landscape])),
         {"changes": [change("Page layout changed", "Page", "Section 1",
                             oldValue="Portrait", newValue="Landscape")]},
         notes=["The section's page size turns from A4 portrait to A4 landscape. The card names "
                "only what changed: the orientation, not the size."])

    emit("doc-11-compressed-piece", cat, "The same text in another encoding", "Pieces", "find-it",
         ("old.doc", build_doc(body=[h("2. Timeline"), p(TIMELINE_OLD)], compressed=True)),
         ("new.doc", build_doc(body=[h("2. Timeline"), p(TIMELINE_NEW)], compressed=False)),
         {"changes": [change("Text changed", "Text", 'Under "2. Timeline"',
                             oldValue=TIMELINE_OLD, newValue=TIMELINE_NEW,
                             wordsRemoved=["March"], wordsAdded=["May"])]},
         notes=["The old file stores its text as compressed 8-bit characters and the new one as "
                "16-bit ones: the same words, so no card is written for the encoding. The one "
                "real change is the word March, which became May."])

    # ---- leave-alone -------------------------------------------------------
    same = [h("1. Introduction"), p("First"), p("Second")]
    emit("doc-12-same-content-new-container", cat, "The same streams packed again",
         "Leave it alone", "leave-alone",
         ("old.doc", build_doc(body=same,
                               stream_order=["WordDocument", "1Table", "Data",
                                             "\u0005SummaryInformation"])),
         ("new.doc", build_doc(body=same,
                               stream_order=["\u0005SummaryInformation", "Data", "1Table",
                                             "WordDocument"])),
         {},
         notes=["The same four streams, written in another order in the container's directory. "
                "A container is only how the streams are carried, so nothing changed."])

    def page_field(shown):
        return {"runs": [{"special": "fieldBegin"}, {"text": " PAGE "},
                         {"special": "fieldSeparator"}, {"text": shown},
                         {"special": "fieldEnd"}]}

    emit("doc-13-footer-page-numbers", cat, "Footer page numbers", "Leave it alone", "leave-alone",
         ("old.doc", build_doc(body=body,
                               stories=[None, [p("Acme Corp")], None, [page_field("1")], None, None])),
         ("new.doc", build_doc(body=body,
                               stories=[None, [p("Acme Corp")], None, [page_field("2")], None, None])),
         {},
         notes=["The footer holds a PAGE field. The only difference is the number the field "
                "shows (1 in old, 2 in new): the page numbers simply count up, so this is not a "
                "change (SPEC 3.6)."],
         decisions=["OQ-8"])

    filedate = lambda value: struct.pack("<Q", value)
    emit("doc-14-properties-ignored", cat, "Properties that are not compared", "Leave it alone",
         "leave-alone",
         ("old.doc", build_doc(body=[p("Same words")],
                               properties={"title": "Visitor centre plan", "author": "Ann Lee"},
                               dates=[(12, filedate(133_000_000_000_000_000)),
                                      (13, filedate(133_000_000_000_000_000))])),
         ("new.doc", build_doc(body=[p("Same words")],
                               properties={"title": "Visitor centre plan", "author": "Ann Lee"},
                               dates=[(12, filedate(133_000_000_000_000_000)),
                                      (13, filedate(133_500_000_000_000_000))])),
         {},
         notes=["Same body, title and author. Only the two dates of the SummaryInformation "
                "property set (PIDSI_CREATE_DTM and PIDSI_LASTSAVE_DTM) differ, which are never "
                "read (Stage 4 decision 41)."],
         decisions=["Stage 4 decision 41"])


def gen_unsafe_documents():
    """The safety pairs of the three formats (docs/STAGE13_PLAN.md section 9; Stage 13 Part H)."""
    cat = "Difficult and unsafe files"
    p = lambda t: "<text:p>%s</text:p>" % t
    h = lambda t: '<text:h text:outline-level="1">%s</text:h>' % t
    rp = lambda t: "\\pard\\plain %s\\par" % t
    rh = lambda t: "\\pard\\plain\\s1 %s\\par" % t
    dp = lambda t: {"text": t}
    dh = lambda t: {"text": t, "style": 1}

    # ---- unsafe-46: an ODT that declares more unpacked bytes than the limit ----
    # The lie is told about content.xml only: the front desk reads the package's first entry
    # (`mimetype`, stored) to name the format, so that entry stays honest and the file reaches
    # the reader, which refuses it on the declared size before anything is unpacked.
    bomb = {"content.xml": LIMIT_ZIP_UNPACKED + 1}
    emit("unsafe-46-odt-zip-bomb", cat, "ODT declaring more unpacked bytes than the limit",
         "Safety", "safety",
         ("old.odt", build_odt(body=p("Hello"), declared_sizes=bomb)),
         ("new.odt", build_odt(body=p("Hello"), declared_sizes=bomb)),
         {"outcome": "refuse", "file": "old", "message": MSG_UNSAFE},
         notes=["content.xml declares %d unpacked bytes and holds a few hundred. The package's "
                "declared total is over LIMITS.zipUnpackedBytes (200,000,000), so the reader "
                "refuses it as unsafe before a single byte is unpacked (SPEC Stage 4 decision "
                "40)." % (LIMIT_ZIP_UNPACKED + 1),
                "The mimetype entry stays honest: the front desk reads it to name the format, "
                "so the file is an ODT and the refusal is the reader's own."])

    # ---- unsafe-47: an ODT with more entries than the limit --------------------
    many = [{"name": "e%d.txt" % k, "data": "x"} for k in range(LIMIT_ZIP_ENTRIES)]
    emit("unsafe-47-odt-too-many-entries", cat, "ODT with more entries than the limit",
         "Safety", "safety",
         ("old.odt", build_odt(body=p("Hello"), extra=many)),
         ("new.odt", build_odt(body=p("Hello"), extra=many)),
         {"outcome": "refuse", "file": "old", "message": MSG_UNSAFE},
         notes=["The package holds %d entries: the five usual parts and %d one-byte parts. The "
                "file list is read from the end of the zip first, and more than "
                "LIMITS.zipEntries (2,000) entries is refused as unsafe before anything is "
                "unpacked (SPEC Stage 4 decision 40)."
                % (LIMIT_ZIP_ENTRIES + 5, LIMIT_ZIP_ENTRIES)])

    # ---- unsafe-48: a DOCTYPE in content.xml ---------------------------------
    doctype = ('<?xml version="1.0"?><!DOCTYPE office:document-content [<!ENTITY a "aa">]>'
               '<office:document-content '
               'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
               'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">'
               '<office:body><office:text><text:p>&a;</text:p></office:text></office:body>'
               '</office:document-content>')
    emit("unsafe-48-odt-doctype", cat, "ODT whose content.xml holds a DOCTYPE", "Safety", "safety",
         ("old.odt", build_odt(content_xml=doctype)),
         ("new.odt", build_odt(content_xml=doctype)),
         {"outcome": "refuse", "file": "old", "message": MSG_UNSAFE},
         notes=["A DOCTYPE may hold an internal subset, the entities of an entity bomb, so the "
                "XML reader refuses it as unsafe (SPEC Stage 4 decision 48)."])

    # ---- unsafe-49: XML nested deeper than the limit --------------------------
    deep = ("<text:p>" + "<text:span>" * LIMIT_XML_DEPTH + "deep"
            + "</text:span>" * LIMIT_XML_DEPTH + "</text:p>")
    emit("unsafe-49-odt-deep-xml", cat, "ODT whose XML nests deeper than the limit", "Safety",
         "safety",
         ("old.odt", build_odt(body=deep)),
         ("new.odt", build_odt(body=deep)),
         {"outcome": "refuse", "file": "old", "message": MSG_UNSAFE},
         notes=["content.xml nests %d levels deep, the limit itself (LIMITS.xmlMaxDepth = 256): "
                "one level deeper is refused as unsafe (SPEC Stage 4 decision 48)."
                % LIMIT_XML_DEPTH])

    # ---- unsafe-50: a script part in the package ------------------------------
    script = ("# A harmless script of the DiffDoc answer key.\n"
              "# The only command it holds creates one marker file.\n"
              "open(%r, \"w\").close()\n" % MARKER_ODT)
    script_part = [{"name": "Scripts/macro.py", "data": script}]
    emit("unsafe-50-odt-script-part", cat, "ODT with a script part", "Nothing is run", "safety",
         ("old.odt", build_odt(body=h("2. Timeline") + p(TIMELINE_OLD), extra=script_part)),
         ("new.odt", build_odt(body=h("2. Timeline") + p(TIMELINE_NEW), extra=script_part)),
         {"changes": [change("Text changed", "Text", 'Under "2. Timeline"',
                             oldValue=TIMELINE_OLD, newValue=TIMELINE_NEW,
                             wordsRemoved=["March"], wordsAdded=["May"])]},
         notes=["The package holds a script part, Scripts/macro.py. It is harmless: the only "
                "command it holds creates one marker file with the fixed name " + MARKER_ODT
                + ". Nothing is deleted and nothing is changed by it.",
                "The reader unpacks only the parts it names (the manifest, mimetype, styles.xml, "
                "content.xml, meta.xml and the picture parts), so the script part is never "
                "unpacked, never parsed and never run. The expected cards are the one text "
                "change, and nothing else.",
                "The marker-file proof is the test of Part I (docs/STAGE13_PLAN.md section 5)."],
         decisions=["Stage 13 plan section 5"])

    # ---- unsafe-51: a Word file named .odt ------------------------------------
    intro = "This plan describes how the new visitor centre will be built and opened."
    plan = lambda timeline: [
        w_para("1. Introduction", style="Heading1"), w_para(intro),
        w_para("All figures in this plan are estimates and may change."),
        w_para("2. Timeline", style="Heading1"), w_para(timeline),
        w_para("3. Risks", style="Heading1"),
        w_para("The main risk is a late delivery of the glass panels for the entrance.")]
    emit("unsafe-51-odt-renamed", cat, "A Word file named .odt", "Safety", "safety",
         ("old.odt", build_docx(plan(TIMELINE_OLD), "Visitor centre plan")),
         ("new.odt", build_docx(plan(TIMELINE_NEW), "Visitor centre plan")),
         {"outcome": "refuse", "file": "old", "message": MSG_DAMAGED},
         notes=["The two files are ordinary Word files whose names end in .odt. A name that claims "
                "one of the three endings on bytes that are not that format is a damaged file "
                "(the owner's answer of 2026-12-13, 13.26, read as it is written): the package "
                "holds word/document.xml, which is a Word file and not an OpenDocument Text "
                "package, so the pair is refused with the damaged message.",
                "Before Stage 13 Part H round 2 the pair was compared as Word and expected the one "
                "text change; the engine was changed, not the pair."],
         decisions=["Stage 13 decision 13.26"])

    # ---- unsafe-52: an RTF nested 10,000 groups deep --------------------------
    deep_rtf = b"{\\rtf1" + b"{\\a" * 10000 + b"text" + b"}" * 10000 + b"}"
    emit("unsafe-52-rtf-deep-groups", cat, "RTF nested 10,000 groups deep", "Safety", "safety",
         ("old.rtf", deep_rtf), ("new.rtf", deep_rtf),
         {"outcome": "refuse", "file": "old", "message": MSG_UNSAFE},
         notes=["The file is %d bytes and nests 10,001 groups. The front desk scans the bytes "
                "for the nesting before any parser sees the file, and deeper than "
                "LIMITS.rtfMaxDepth (256) is refused (13.5). The answer under .rtf is the unsafe "
                "message, what a too-deep SVG, JSON or XML file already gets (the owner's answer "
                "of 2026-12-13, 13.30)." % len(deep_rtf)],
         decisions=["Stage 13 decision 13.30"])

    # ---- unsafe-53: an RTF with one closing brace too many --------------------
    unbalanced = b"{\\rtf1\\ansi\\deff0\\pard\\plain Hello\\par}}"
    emit("unsafe-53-rtf-unbalanced", cat, "RTF with one brace too many", "Safety", "safety",
         ("old.rtf", unbalanced), ("new.rtf", unbalanced),
         {"outcome": "refuse", "file": "old", "message": MSG_DAMAGED},
         notes=["The front desk's nesting scan only counts how deep the groups nest, so the file "
                "is an RTF and reaches the reader, which finds one closing brace too many and "
                "refuses it as damaged."])

    # ---- unsafe-54: an RTF with an embedded object ---------------------------
    ole = matrix_container([{"name": "\x01Ole10Native",
                             "data": ("touch " + MARKER_RTF).encode("ascii")}])
    obj = ("\\pard\\plain{\\object\\objemb{\\*\\objdata %s}}"
           "{\\*\\objclass Word.Document.8}{\\*\\objname evil}{\\*\\result Nothing}\\par"
           % ole.hex())
    emit("unsafe-54-rtf-object", cat, "RTF with an embedded object", "Nothing is run", "safety",
         ("old.rtf", build_rtf(body=rh("2. Timeline") + rp(TIMELINE_OLD) + obj)),
         ("new.rtf", build_rtf(body=rh("2. Timeline") + rp(TIMELINE_NEW) + obj)),
         {"changes": [change("Text changed", "Text", 'Under "2. Timeline"',
                             oldValue=TIMELINE_OLD, newValue=TIMELINE_NEW,
                             wordsRemoved=["March"], wordsAdded=["May"])]},
         notes=["The \\object group's \\objdata is a real Compound File container (%d bytes) "
                "holding one stream whose only content is the command `touch %s`. Nothing is "
                "deleted and nothing is changed by it." % (len(ole), MARKER_RTF),
                "The reader skips \\object, \\objdata, \\objclass, \\objname and \\result whole, "
                "so no word of the object reaches the text and nothing is ever run. The expected "
                "cards are the one text change, and nothing else.",
                "The marker-file proof is the test of Part I (docs/STAGE13_PLAN.md section 5)."],
         decisions=["Stage 13 plan section 5"])

    # ---- unsafe-55: an RTF with a 1,000,000-byte \bin group -----------------
    # The reviewer's fix (Stage 13 Part H round 2): at 50 MB the file was refused for its size
    # and never read, so it never tested what it is for. This one is read, under every limit.
    bin_data = bytearray(1_000_000)
    for at in (1_000, 250_000, 500_000, 750_000, 999_000):
        bin_data[at:at + len("SECRET")] = b"SECRET"
    huge_head = ("{\\rtf1\\ansi\\ansicpg1252\\deff0\r\n" + RTF_DECLARATIONS + "\r\n"
                 "\\pard\\plain\\s1 2. Timeline\\par\r\n"
                 "\\pard\\plain The SECRET is planned for %s.\\par\r\n"
                 "\\pard\\plain{\\pict\\pngblip\\picwgoal1440\\pichgoal720 \\bin%d "
                 % ("%s", len(bin_data)))
    huge_tail = "}\\par\r\n}"
    old_huge = latin1_bytes(huge_head % "March") + bytes(bin_data) + latin1_bytes(huge_tail)
    new_huge = latin1_bytes(huge_head % "April") + bytes(bin_data) + latin1_bytes(huge_tail)
    emit("unsafe-55-rtf-huge-bin", cat, "RTF with a 1,000,000-byte \\bin group", "Nothing is run",
         "safety",
         ("old.rtf", old_huge), ("new.rtf", new_huge),
         {"changes": [change("Text changed", "Text", 'Under "2. Timeline"',
                             oldValue="The SECRET is planned for March.",
                             newValue="The SECRET is planned for April.",
                             wordsRemoved=["March"], wordsAdded=["April"])]},
         notes=["Each file is an ordinary small RTF with one picture whose \\bin group holds "
                "1,000,000 bytes: NUL bytes, and the word SECRET written five times inside them. "
                "The same word is real text in the paragraph above, so a reader that ever turned "
                "the picture's bytes into text would show it twice.",
                "The two files differ in one word of the paragraph (March became April) and in "
                "nothing else: the picture's bytes are the same in both. The expected answer is "
                "that one text change, and no card and no text holding the \\bin group's bytes.",
                "The file is read under every limit (about 1 MB, the RTF nesting limit and the "
                "50 MB file limit), and it is stored in the repository: its size does not need "
                "the on-demand builder that unsafe-05's PDF and the hostile files of Stage 10 "
                "Part C use."])

    # ---- unsafe-56: an RTF named .doc ----------------------------------------
    emit("unsafe-56-rtf-named-doc", cat, "An RTF named .doc", "Safety", "safety",
         ("old.doc", build_rtf(body=rp("Hello"))),
         ("new.doc", build_rtf(body=rp("Hello"))),
         {"outcome": "refuse", "file": "old", "message": MSG_DAMAGED},
         notes=["The bytes are an RTF and the name ends in .doc. An RTF is read only under its "
                "own ending (13.24), and a name that claims .doc on bytes that are not a Word "
                "97-2003 file is a damaged file, the message a misnamed .docx already gets (the "
                "owner's answer of 2026-12-13, 13.26)."],
         decisions=["Stage 13 decision 13.26"])

    # ---- unsafe-57: a container whose FAT cycles -----------------------------
    emit("unsafe-57-doc-fat-cycle", cat, "DOC whose FAT cycles", "Safety", "safety",
         ("old.doc", build_doc(body=[dp("Hello")], pad_word=8192, cycle_at=1)),
         ("new.doc", build_doc(body=[dp("Hello")], pad_word=8192, cycle_at=1)),
         {"outcome": "refuse", "file": "old", "message": MSG_UNSAFE},
         notes=["Two sectors of the FAT point at each other. The front desk walks every sector "
                "chain on the raw bytes, with a step cut-off, before the bytes are given to any "
                "library, and a file named .doc whose chain cycles is refused as unsafe (the "
                "owner's answer of 2026-12-13, 13.33): what a too-deep RTF, SVG, JSON or XML "
                "file gets, and what the DOC reader itself says for the same bytes.",
                "Under any other ending the file keeps today's answer (13.24): under .odt and "
                ".rtf it is damaged."],
         decisions=["Stage 13 decision 13.33"])

    # ---- unsafe-58: a container with more directory entries than the limit ---
    emit("unsafe-58-doc-many-streams", cat, "DOC with more directory entries than the limit",
         "Safety", "safety",
         ("old.doc", build_doc(body=[dp("Hello")], filler=LIMIT_CFB_ENTRIES - 4)),
         ("new.doc", build_doc(body=[dp("Hello")], filler=LIMIT_CFB_ENTRIES - 4)),
         {"outcome": "refuse", "file": "old", "message": MSG_UNSAFE},
         notes=["The directory holds %d entries (the root, the four streams and the fillers), one "
                "more than LIMITS.cfbEntries (2,000). The front desk counts the directory's "
                "entries on the raw bytes, before any library opens the container, and a file "
                "named .doc whose directory is over the limit is refused as unsafe (the owner's "
                "answer of 2026-12-13, 13.33)."
                % (LIMIT_CFB_ENTRIES + 1),
                "Under any other ending the file keeps today's answer (13.24): under .odt and "
                ".rtf it is damaged."],
         decisions=["Stage 13 decision 13.33"])

    # ---- unsafe-59: a container with no WordDocument stream ------------------
    emit("unsafe-59-doc-not-word", cat, "A container with no WordDocument stream", "Safety",
         "safety",
         ("old.doc", build_doc(body=[dp("Hello")], no_word_document=True)),
         ("new.doc", build_doc(body=[dp("Hello")], no_word_document=True)),
         {"outcome": "refuse", "file": "old", "message": MSG_DAMAGED},
         notes=["A Compound File container that holds no WordDocument stream is not a Word "
                "97-2003 file (it is an .xls, a .ppt or an OLE embedding). Under .doc the answer "
                "is the damaged message, as the misnamed matrix says for the same container "
                "(the owner's answer of 2026-12-13, 13.26)."],
         decisions=["Stage 13 decision 13.26"])

    # ---- unsafe-60: a DOC with a macro storage -------------------------------
    macro = ("touch " + MARKER_DOC).encode("ascii")
    emit("unsafe-60-doc-macro-storage", cat, "DOC with a macro storage", "Nothing is run", "safety",
         ("old.doc", build_doc(body=[dh("2. Timeline"), dp(TIMELINE_OLD)],
                               macro_storage=True, macro_bytes=macro)),
         ("new.doc", build_doc(body=[dh("2. Timeline"), dp(TIMELINE_NEW)],
                               macro_storage=True, macro_bytes=macro)),
         {"changes": [change("Text changed", "Text", 'Under "2. Timeline"',
                             oldValue=TIMELINE_OLD, newValue=TIMELINE_NEW,
                             wordsRemoved=["March"], wordsAdded=["May"])]},
         notes=["The container holds a macro storage (Macros and _VBA_PROJECT_CUR) and a VBA "
                "stream whose only content is the command `touch %s`. Nothing is deleted and "
                "nothing is changed by it." % MARKER_DOC,
                "The reader takes out of the container only the four streams it names "
                "(WordDocument, the table stream, Data and \\005SummaryInformation), so the macro "
                "storage is never read and nothing is ever run. The expected cards are the one "
                "text change, and nothing else.",
                "The marker-file proof is the test of Part I (docs/STAGE13_PLAN.md section 5)."],
         decisions=["Stage 13 plan section 5"])

    # ---- unsafe-61: a password-protected DOC ---------------------------------
    emit("unsafe-61-doc-encrypted", cat, "A password-protected DOC", "Safety", "safety",
         ("old.doc", build_doc(body=[dp("Secret words")], encrypted=True)),
         ("new.doc", build_doc(body=[dp("Secret words")], encrypted=True)),
         {"outcome": "refuse", "file": "old", "message": MSG_DOC_PASSWORD},
         notes=["The File Information Block says the file is encrypted. DiffDoc never tries a "
                "password: the reader refuses the file with the DOC message of the owner's "
                "answer of 2026-12-12 (13.20)."],
         decisions=["Stage 13 decision 13.20"])


def gen_misnamed():
    """The 25 misnamed pairs of the round-2 matrix (docs/STAGE13_PLAN.md section 9; the
    correction of Part H: the answers are the ones of today's matrix test at e07ee2c, not the
    ones of master 85d13d5)."""
    cat = "Misnamed files"
    # (id, the name the matrix gives the bytes, the bytes, the expected answer)
    cases = [
        ("misnamed-01-rtf-no-nul-txt", "rtf-no-nul.txt", MATRIX_RTF, None),
        ("misnamed-02-rtf-no-nul-md", "rtf-no-nul.md", MATRIX_RTF, None),
        ("misnamed-03-rtf-no-nul-py", "rtf-no-nul.py", MATRIX_RTF, None),
        ("misnamed-04-rtf-no-nul-json", "rtf-no-nul.json", MATRIX_RTF, None),
        ("misnamed-05-rtf-no-nul-docx", "rtf-no-nul.docx", MATRIX_RTF, MSG_DAMAGED),
        ("misnamed-06-rtf-no-nul-doc", "rtf-no-nul.doc", MATRIX_RTF, MSG_DAMAGED),
        ("misnamed-07-rtf-no-nul-no-ending", "rtf-no-nul", MATRIX_RTF, MSG_UNSUPPORTED_KIND),
        ("misnamed-08-rtf-bin-txt", "rtf-bin.txt", MATRIX_RTF_BIN, MSG_DAMAGED),
        ("misnamed-09-rtf-bin-md", "rtf-bin.md", MATRIX_RTF_BIN, MSG_DAMAGED),
        ("misnamed-10-rtf-bin-py", "rtf-bin.py", MATRIX_RTF_BIN, MSG_DAMAGED),
        ("misnamed-11-rtf-bin-json", "rtf-bin.json", MATRIX_RTF_BIN, MSG_DAMAGED),
        ("misnamed-12-rtf-bin-docx", "rtf-bin.docx", MATRIX_RTF_BIN, MSG_DAMAGED),
        ("misnamed-13-rtf-bin-doc", "rtf-bin.doc", MATRIX_RTF_BIN, MSG_DAMAGED),
        ("misnamed-14-rtf-bin-no-ending", "rtf-bin", MATRIX_RTF_BIN, MSG_UNSUPPORTED_KIND),
        ("misnamed-15-odt-docx", "odt.docx", MATRIX_ODT, MSG_DAMAGED),
        ("misnamed-16-odt-zip", "odt.zip", MATRIX_ODT, msg_unsupported_format("zip")),
        ("misnamed-17-odt-txt", "odt.txt", MATRIX_ODT, MSG_DAMAGED),
        ("misnamed-18-doc-docx", "doc.docx", MATRIX_DOC, MSG_DAMAGED),
        ("misnamed-19-doc-xls", "doc.xls", MATRIX_DOC, msg_unsupported_format("xls")),
        ("misnamed-20-doc-txt", "doc.txt", MATRIX_DOC, MSG_DAMAGED),
        ("misnamed-21-doc-no-ending", "doc", MATRIX_DOC, MSG_UNSUPPORTED_KIND),
        ("misnamed-22-hybrid-docx", "hybrid.docx", MATRIX_HYBRID, MSG_UNSAFE),
        ("misnamed-23-hybrid-odt", "hybrid.odt", MATRIX_HYBRID, MSG_UNSAFE),
        ("misnamed-24-no-word-document-doc", "no-word-document.doc", MATRIX_NO_WORD, MSG_DAMAGED),
        ("misnamed-25-no-word-document-docx", "no-word-document.docx", MATRIX_NO_WORD, MSG_DAMAGED),
    ]
    for pid, matrix_name, data, message in cases:
        ending = matrix_name[matrix_name.rfind("."):] if "." in matrix_name else ""
        old_name = "old" + ending
        new_name = "new" + ending
        if message is None:
            emit(pid, cat, "Misnamed file: " + matrix_name, "Front desk", "leave-alone",
                 (old_name, data), (new_name, data), {},
                 notes=["Both files hold the same bytes: the " + matrix_name + " of the misnamed "
                        "matrix, byte for byte. The front desk accepts the pair and the reader "
                        "reads it, so the right answer is no change at all.",
                        "The ending decides (13.24): the bytes are an RTF, but under this name "
                        "they are read as the text format the name claims."])
        else:
            emit(pid, cat, "Misnamed file: " + matrix_name, "Front desk", "safety",
                 (old_name, data), (new_name, data),
                 {"outcome": "refuse", "file": "old", "message": message},
                 notes=["Both files hold the same bytes: the " + matrix_name + " of the misnamed "
                        "matrix, byte for byte. The front desk refuses the pair with this exact "
                        "message, which is the answer of today's matrix test "
                        "(packages/engine/src/intake/misnamedFiles.test.ts at e07ee2c)."])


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
    gen_odt()
    gen_rtf()
    gen_doc()
    gen_unsafe_documents()
    gen_misnamed()
    assert len(INDEX) == 283, len(INDEX)
    kinds = {}
    for p in INDEX:
        kinds[p["kind"]] = kinds.get(p["kind"], 0) + 1
    (KEY / "index.json").write_text(json.dumps(
        {"specSection": "SPEC.md section 10 (79 of the 283 pairs); the other 204 are in no section 10 row",
         "pairCount": len(INDEX), "kinds": kinds,
         "pairs": INDEX}, indent=2, ensure_ascii=False) + "\n")
    print(f"Wrote {len(INDEX)} pairs: {kinds}")


if __name__ == "__main__":
    main()
