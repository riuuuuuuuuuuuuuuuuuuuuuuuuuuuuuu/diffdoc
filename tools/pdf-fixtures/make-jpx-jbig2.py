# Builds three tiny synthetic one-page PDFs for the Chromium check of pdf.js's
# no-WebAssembly fallbacks (Stage 6 Part C2, SPEC Stage 6 decision 131): the
# same flat test pattern (dark bars and a ring, 400 x 300) stored as JPEG 2000
# (jpx.pdf, lossless), as JBIG2 (jbig2.pdf, an MMR generic region) and as plain
# Flate (flate.pdf, the reference). Drawn right, all three give the same page.
# The same bytes every run. Needs Pillow with JPEG 2000 and libtiff, as in the
# answer-key venv:
#   tools/answer-key/.venv/bin/python -I tools/pdf-fixtures/make-jpx-jbig2.py [out dir]
#   (default packages/engine/src/readers/pdf/page-fixtures)
import io, os, struct, sys, zlib
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '../../packages/engine/src/readers/pdf/page-fixtures')


def write_pdf(path, image_dict, image_data):
    draw = b'q 400 0 0 300 106 246 cm /Im1 Do Q'
    objs = [
        b'<< /Type /Catalog /Pages 2 0 R >>',
        b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>',
        b'<< /Length %d >>\nstream\n' % len(draw) + draw + b'\nendstream',
        image_dict + b' /Length %d >>\nstream\n' % len(image_data) + image_data + b'\nendstream',
    ]
    out = bytearray(b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')
    offsets = []
    for i, body in enumerate(objs, 1):
        offsets.append(len(out))
        out += b'%d 0 obj\n' % i + body + b'\nendobj\n'
    xref = len(out)
    out += b'xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1)
    for o in offsets:
        out += b'%010d 00000 n \n' % o
    out += b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objs) + 1, xref)
    assert len(out) < 50_000, (path, len(out))
    with open(path, 'wb') as f:
        f.write(out)


# The pattern, black and white so all three encodings hold the same pixels.
pattern = Image.new('L', (400, 300), 220)
d = ImageDraw.Draw(pattern)
for x in range(0, 400, 40):
    d.rectangle([x, 20, x + 18, 120], fill=30)
d.ellipse([140, 140, 260, 260], outline=10, width=14)
bw = pattern.point(lambda v: 0 if v < 128 else 255).convert('1')

# JPEG 2000, lossless.
b = io.BytesIO()
bw.convert('L').save(b, 'JPEG2000', irreversible=False)
write_pdf(os.path.join(OUT, 'jpx.pdf'), b'<< /Type /XObject /Subtype /Image /Width 400 /Height 300 /Filter /JPXDecode', b.getvalue())

# JBIG2, embedded organisation (T.88 annex D.3): page information, then an immediate generic region coded with
# MMR, whose data is T.6 (CCITT G4) taken from a one-strip TIFF. JBIG2 1 is black, so the TIFF is written inverted.
t = io.BytesIO()
bw.point(lambda v: 255 - v).save(t, 'TIFF', compression='group4', tiffinfo={278: 300})
tiff = Image.open(t)
(offset,), (count,) = tiff.tag_v2[273], tiff.tag_v2[279]
g4 = t.getvalue()[offset:offset + count]


def segment(number, kind, data, page=1):
    return struct.pack('>IBBB', number, kind, 0x00, page) + struct.pack('>I', len(data)) + data


page_info = struct.pack('>IIIIBH', 400, 300, 0, 0, 0x01, 0)
region = struct.pack('>IIIIB', 400, 300, 0, 0, 0) + bytes([0x01])  # region information, then generic flags: MMR
jbig2 = segment(0, 48, page_info) + segment(1, 38, region + g4) + segment(2, 49, b'')
write_pdf(os.path.join(OUT, 'jbig2.pdf'), b'<< /Type /XObject /Subtype /Image /Width 400 /Height 300 /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /JBIG2Decode', jbig2)

# The reference: the same pixels as plain Flate.
write_pdf(os.path.join(OUT, 'flate.pdf'), b'<< /Type /XObject /Subtype /Image /Width 400 /Height 300 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode', zlib.compress(bw.convert('L').tobytes(), 9))
