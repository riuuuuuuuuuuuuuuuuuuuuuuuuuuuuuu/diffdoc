"""Build the pair of Word files the mockup shows (Stage 11 Part G2).

The mockup's result screen is a Word document called Project_Proposal.docx
with 12 changes. This script builds the two sides of that document so the
built site can be compared with the mockup side by side:

    tools/browser-checks/pairs/mockup-word/Project_Proposal_v1.docx   (old)
    tools/browser-checks/pairs/mockup-word/Project_Proposal_v2.docx   (new)

The wording is the mockup's own: the title, the "1. Introduction" heading,
the paragraph about the proposed/updated solution, the three bullets, the
"2. Timeline" heading, the date and the picture at the foot. The picture is a
real photo from the answer key (img-real-01), so the picture inside the Word
file is really changed.

Nothing here is part of the answer key: the files live in the folder the
browser checks build on demand, and no expected.json is written.

Run from the repo root:

    python3 tools/browser-checks/make-mockup-pair.py
"""

import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tools" / "browser-checks" / "pairs" / "mockup-word"
PHOTO_OLD = ROOT / "answer-key" / "pairs" / "img-34-real-market" / "old.jpg"
PHOTO_NEW = ROOT / "answer-key" / "pairs" / "img-34-real-market" / "new.jpg"

ZIP_TIME = (2026, 1, 1, 0, 0, 0)

W_NS = ('xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
        'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"')

STYLES_XML = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles {W_NS}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
</w:styles>"""

NUMBERING_XML = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering {W_NS}>
<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="&#8226;"/></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>"""


def xml_escape(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def run(text, bold=False, size=None):
    rpr = ""
    if bold:
        rpr += "<w:b/>"
    if size:
        rpr += f'<w:sz w:val="{size}"/>'
    rpr = f"<w:rPr>{rpr}</w:rPr>" if rpr else ""
    return f'<w:r>{rpr}<w:t xml:space="preserve">{xml_escape(text)}</w:t></w:r>'


def para(content, style=None, bullet=False):
    ppr = ""
    if style:
        ppr += f'<w:pStyle w:val="{style}"/>'
    if bullet:
        ppr += '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'
    ppr = f"<w:pPr>{ppr}</w:pPr>" if ppr else ""
    if isinstance(content, str):
        content = run(content)
    else:
        content = "".join(content)
    return f"<w:p>{ppr}{content}</w:p>"


def picture(rid, cx, cy, pic_id):
    return ('<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">'
            f'<wp:extent cx="{cx}" cy="{cy}"/><wp:docPr id="{pic_id}" name="Picture {pic_id}"/>'
            '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'
            '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
            f'<pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="image{pic_id}.jpg"/><pic:cNvPicPr/></pic:nvPicPr>'
            f'<pic:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
            f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>'
            '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>'
            '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>')


OLD_BODY = [
    para([run("Project Proposal", bold=True, size=36)]),
    para("1. Introduction", style="Heading1"),
    para("This document outlines the proposed solution for improving our current platform. "
         "The primary goal is to enhance user experience and increase engagement through "
         "a series of targeted improvements."),
    para("Improve loading speed by 50%", bullet=True),
    para("Enhance user interface", bullet=True),
    para("Add analytics dashboard", bullet=True),
    para("2. Timeline", style="Heading1"),
    para("The project is expected to be completed in Q4 2026."),
    picture("rIdPic", 4114800, 2314575, 1),
]

NEW_BODY = [
    para([run("Project Proposal", bold=True, size=36)]),
    para("1. Introduction", style="Heading1"),
    para("This document outlines the updated solution for improving our platform. "
         "The primary goal is to enhance user experience and increase engagement through "
         "a series of targeted improvements."),
    para("Improve loading speed by 70%", bullet=True),
    para("Enhance user interface", bullet=True),
    para("Add advanced analytics dashboard", bullet=True),
    para("2. Timeline", style="Heading1"),
    para("The project is expected to be completed in Q1 2027."),
    picture("rIdPic", 4114800, 2314575, 1),
]


COMMENTS_XML = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:comments {W_NS}>
<w:comment w:id="1" w:author="Reviewer" w:date="2026-01-01T00:00:00Z" w:initials="R">
<w:p><w:r><w:t>Please check this figure before we send the file out.</w:t></w:r></w:p>
</w:comment>
</w:comments>"""


def build(body, photo, name, out_dir=None, comments=False):
    out_dir = out_dir or OUT
    content_types = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                     '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                     '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                     '<Default Extension="xml" ContentType="application/xml"/>'
                     '<Default Extension="jpg" ContentType="image/jpeg"/>'
                     '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
                     '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
                     '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>'
                     + ('<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>' if comments else '') +
                     '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
                     '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
                     '</Types>')
    rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
            '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
            '</Relationships>')
    doc_rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
                '<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>'
                '<Relationship Id="rIdPic" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.jpg"/>'
                + ('<Relationship Id="rIdComments" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>' if comments else '') +
                '</Relationships>')
    core = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
            'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
            'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            '<dc:title>Project Proposal</dc:title><dc:creator>DiffDoc</dc:creator>'
            '<dcterms:created xsi:type="dcterms:W3CDTF">2026-01-01T00:00:00Z</dcterms:created>'
            '<dcterms:modified xsi:type="dcterms:W3CDTF">2026-01-01T00:00:00Z</dcterms:modified>'
            '</cp:coreProperties>')
    app = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
           '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
           '<Application>DiffDoc</Application></Properties>')
    document = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document {W_NS}>'
                '<w:body>' + "".join(body) +
                '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
                '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" '
                'w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>')

    def write(z, part, data):
        info = zipfile.ZipInfo(part, ZIP_TIME)
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, data)

    with zipfile.ZipFile(out_dir / name, "w") as z:
        write(z, "[Content_Types].xml", content_types)
        write(z, "_rels/.rels", rels)
        write(z, "word/document.xml", document)
        write(z, "word/_rels/document.xml.rels", doc_rels)
        write(z, "word/styles.xml", STYLES_XML)
        write(z, "word/numbering.xml", NUMBERING_XML)
        if photo is not None:
            write(z, "word/media/image1.jpg", photo)
        if comments:
            write(z, "word/comments.xml", COMMENTS_XML)
        write(z, "docProps/core.xml", core)
        write(z, "docProps/app.xml", app)


# The pair with a comment in it: the notice of SPEC section 8 ("Notes, comments and text boxes
# inside Word files aren't compared.") has no pair of its own in the answer key, so one is built here.
NOTES_OUT = ROOT / "tools" / "browser-checks" / "pairs" / "mockup-notes"

NOTES_OLD = [
    para([run("Visitor centre plan", bold=True, size=32)]),
    para("The centre opens in the spring."),
]

NOTES_NEW = [
    para([run("Visitor centre plan", bold=True, size=32)]),
    para("The centre opens in the summer."),
]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    build(OLD_BODY, PHOTO_OLD.read_bytes(), "Project_Proposal_v1.docx")
    build(NEW_BODY, PHOTO_NEW.read_bytes(), "Project_Proposal_v2.docx")
    NOTES_OUT.mkdir(parents=True, exist_ok=True)
    build(NOTES_OLD, None, "notes_old.docx", out_dir=NOTES_OUT, comments=True)
    build(NOTES_NEW, None, "notes_new.docx", out_dir=NOTES_OUT, comments=True)
    for d in (OUT, NOTES_OUT):
        for f in sorted(d.iterdir()):
            print(f"{f.relative_to(ROOT)}: {f.stat().st_size} bytes")


if __name__ == "__main__":
    main()
