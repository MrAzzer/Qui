"""Marvin: tekst z plików PDF.

T6: wyciąganie tekstu biblioteką pypdf (pdf_to_text).
T7: czyszczenie "brudnego" tekstu, zanim trafi do promptu (clean_pages).
"""

import re
import unicodedata
from collections import Counter
from io import BytesIO

from pypdf import PdfReader


def pdf_to_text(data: bytes) -> str:
    # Import tutaj, a nie na górze pliku: extract.py importuje ten plik,
    # więc import na górze zrobiłby pętlę importów.
    from app.materials.extract import ExtractionError

    # 1. Otwieramy PDF z bajtów (tak przychodzi plik z uploadu)
    try:
        reader = PdfReader(BytesIO(data))
    except Exception as exc:
        raise ExtractionError("Nie udało się otworzyć pliku PDF (plik jest uszkodzony?)") from exc

    # 2. PDF z hasłem — nie odczytamy go
    if reader.is_encrypted:
        raise ExtractionError("PDF jest zabezpieczony hasłem")

    # 3. Tekst z każdej strony osobno
    pages = []
    for page in reader.pages:
        pages.append(page.extract_text() or "")

    # 4. T7: czyszczenie tekstu
    text = clean_pages(pages)

    # 5. Brak tekstu = najpewniej skan (same obrazki), a OCR nie robimy
    if not text:
        raise ExtractionError("PDF nie zawiera tekstu (to może być skan)")
    return text


# ---------------- T7: czyszczenie tekstu ----------------

def clean_line(line: str) -> str:
    """Jedna linia: dziwne znaki out, wielokrotne spacje -> jedna."""
    # "ﬁ" -> "fi" i inne dziwne odmiany zwykłych znaków
    line = unicodedata.normalize("NFKC", line)
    # tabulatory i wiele spacji -> jedna spacja
    line = re.sub(r"\s+", " ", line)
    # usuwamy znaki niedrukowalne (śmieci z PDF, np. \x00, znaki prywatne fontów)
    line = "".join(ch for ch in line if ch.isprintable())
    return line.strip()


def has_letters(line: str) -> bool:
    return any(ch.isalpha() for ch in line)


def repeated_lines(pages_lines: list[list[str]]) -> set[str]:
    """Nagłówki i stopki: pierwsza/ostatnia linia strony, jeśli powtarza się na co najmniej połowie stron.

    Sprawdzamy tylko pierwszą i ostatnią niepustą linię strony (tam są nagłówki i stopki).
    Cyfry zamieniamy na '#', żeby "Strona 1" i "Strona 2" liczyły się jako ta sama linia.
    Działa dopiero od 3 stron (przy 1-2 stronach nie da się tego odróżnić od treści).
    """
    if len(pages_lines) < 3:
        return set()
    counts = Counter()
    for lines in pages_lines:
        non_empty = [line for line in lines if line]
        top_and_bottom = non_empty[:1] + non_empty[-1:]
        for key in {re.sub(r"\d+", "#", line) for line in top_and_bottom}:
            counts[key] += 1
    return {key for key, n in counts.items() if n >= len(pages_lines) / 2}


def clean_pages(pages: list[str]) -> str:
    """Cały tekst PDF (lista stron) -> czysty tekst dla AI."""
    # 1. czyścimy każdą linię każdej strony
    pages_lines = [[clean_line(line) for line in page.splitlines()] for page in pages]

    # 2. szukamy nagłówków i stopek powtarzających się na stronach
    headers = repeated_lines(pages_lines)

    kept_pages = []
    for lines in pages_lines:
        kept = []
        for line in lines:
            if not line:
                kept.append("")  # pusta linia = koniec akapitu, zostawiamy
            elif re.sub(r"\d+", "#", line) in headers:
                continue  # nagłówek / stopka
            elif not has_letters(line):
                continue  # numer strony, kreski, wiersz tabeli z samymi liczbami
            else:
                kept.append(line)
        kept_pages.append("\n".join(kept))
    text = "\n\n".join(kept_pages)

    # 3. sklejamy wyrazy przeniesione do nowej linii: "waż-\nny" -> "ważny"
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)
    # 4. maks. jedna pusta linia z rzędu
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()
