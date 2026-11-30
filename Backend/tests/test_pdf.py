"""Marvin: testy PDF — T6 wyciąganie tekstu, T7 czyszczenie tekstu."""

import pytest

from app.materials.extract import ExtractionError, extract_text
from app.materials.pdf import clean_line, clean_pages


def make_pdf(text: str) -> bytes:
    """Najprostszy poprawny PDF z jedną stroną i podanym tekstem (bez dodatkowych bibliotek)."""
    content = f"BT /F1 12 Tf 72 712 Td ({text}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = b"%PDF-1.4\n"
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % number + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    out += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref)
    return out


NOTES = "Photosynthesis produces glucose and oxygen from carbon dioxide and water."


def test_pdf_text_is_extracted():
    assert "Photosynthesis produces glucose" in extract_text("notatki.pdf", make_pdf(NOTES))


def test_pdf_extension_is_case_insensitive():
    assert "glucose" in extract_text("NOTATKI.PDF", make_pdf(NOTES))


def test_broken_pdf_is_rejected():
    with pytest.raises(ExtractionError, match="uszkodzony"):
        extract_text("zepsuty.pdf", b"to nie jest pdf")


def test_pdf_without_text_is_rejected():
    with pytest.raises(ExtractionError, match="skan"):
        extract_text("skan.pdf", make_pdf(""))


def test_upload_pdf_material(client, auth_headers):
    res = client.post("/api/materials", headers=auth_headers,
                      files={"file": ("biologia.pdf", make_pdf(NOTES), "application/pdf")})
    assert res.status_code == 201, res.text
    assert res.json()["preview"].startswith("Photosynthesis")


def test_upload_broken_pdf_gives_422(client, auth_headers):
    res = client.post("/api/materials", headers=auth_headers,
                      files={"file": ("zepsuty.pdf", b"%PDF-1.4 smieci", "application/pdf")})
    assert res.status_code == 422


# ---------------- T7: czyszczenie tekstu ----------------

def test_clean_line_removes_spaces_and_weird_chars():
    assert clean_line("  Ala\x00   ma\t\tkota   ") == "Ala ma kota"
    assert clean_line("ﬁzyka") == "fizyka"  # ligatura "ﬁ" -> "fi"


def test_lines_without_letters_are_removed():
    text = clean_pages(["Tabela planet\n| 1 | 0,33 | 57,9 |\n-----------\n12\nZiemia jest trzecia"])
    assert text == "Tabela planet\nZiemia jest trzecia"


def test_hyphenated_words_are_joined():
    assert clean_pages(["Fotosynteza to waż-\nny proces"]) == "Fotosynteza to ważny proces"


def test_headers_and_page_numbers_are_removed():
    pages = [f"Biologia - notatki\nTreść strony {n} o roślinach\nStrona {n} z 3" for n in (1, 2, 3)]
    text = clean_pages(pages)
    assert "Biologia - notatki" not in text
    assert "Strona" not in text
    assert "Treść strony 2 o roślinach" in text


def test_short_documents_keep_first_line():
    # przy 1-2 stronach nie zgadujemy nagłówków, nic nie ginie
    assert clean_pages(["Tytuł\nTreść", "Tytuł\nInna treść"]).startswith("Tytuł")
