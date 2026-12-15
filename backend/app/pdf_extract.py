"""PDF -> plain text, locally, with a check for scanned (image-only) PDFs."""

from __future__ import annotations

import io
import re
from dataclasses import dataclass

from pypdf import PdfReader
from pypdf.errors import PdfReadError

MAX_PDF_BYTES = 15 * 1024 * 1024
MIN_CHARS = 200  # below this the PDF is almost certainly scanned or empty


class PdfError(ValueError):
    pass


@dataclass
class Extracted:
    text: str
    pages: int


def _clean(text: str) -> str:
    text = text.replace("\x00", "")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n\s*\n\s*\n+", "\n\n", text)
    return text.strip()


def extract_pdf_text(data: bytes, label: str = "PDF") -> Extracted:
    if not data:
        raise PdfError(f"The {label} file is empty.")
    if len(data) > MAX_PDF_BYTES:
        raise PdfError(f"The {label} is larger than 15 MB.")
    if not data.lstrip()[:5].startswith(b"%PDF"):
        raise PdfError(f"The {label} is not a PDF file.")
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            try:
                reader.decrypt("")
            except Exception as e:  # noqa: BLE001
                raise PdfError(f"The {label} is password-protected.") from e
        pages = [(p.extract_text() or "") for p in reader.pages]
    except PdfError:
        raise
    except (PdfReadError, Exception) as e:  # noqa: BLE001 - pypdf raises many types
        raise PdfError(f"Could not read the {label}: {e}") from e

    text = _clean("\n\n".join(pages))
    if len(text) < MIN_CHARS:
        raise PdfError(
            f"The {label} has almost no selectable text (it may be a scanned image). "
            "Please upload a text-based PDF."
        )
    return Extracted(text=text, pages=len(pages))
