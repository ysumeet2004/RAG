from io import BytesIO
from pathlib import PurePath
from docx import Document as WordDocument
from docx.opc.exceptions import PackageNotFoundError
from pypdf import PdfReader
from pypdf.errors import PdfReadError

MAX_UPLOAD_BYTES = 20 * 1024 * 1024
SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md"}


class DocumentParseError(ValueError):
    pass


def extract_text(filename: str, content: bytes) -> str:
    extension = PurePath(filename).suffix.lower()
    if extension not in SUPPORTED_EXTENSIONS:
        raise DocumentParseError("Supported file types are PDF, DOCX, TXT, and Markdown.")
    if not content:
        raise DocumentParseError("This file is empty.")

    try:
        if extension in {".txt", ".md"}:
            text = content.decode("utf-8-sig")
        elif extension == ".pdf":
            reader = PdfReader(BytesIO(content))
            text = "\n".join(page.extract_text() or "" for page in reader.pages)
        else:
            document = WordDocument(BytesIO(content))
            text = "\n".join(paragraph.text for paragraph in document.paragraphs)
    except (UnicodeDecodeError, OSError, ValueError, PdfReadError, PackageNotFoundError) as exc:
        raise DocumentParseError("The file could not be read. Check that it is a valid, unencrypted document.") from exc

    normalized = "\n".join(line.strip() for line in text.splitlines()).strip()
    if not normalized:
        raise DocumentParseError("No readable text was found in this file.")
    return normalized


def chunk_text(text: str, max_chars: int = 1200, overlap_chars: int = 180) -> list[str]:
    if max_chars < 1 or overlap_chars < 0:
        raise ValueError("Chunk size must be positive and overlap cannot be negative.")
    words = [
        word[start : start + max_chars]
        for word in text.split()
        for start in range(0, len(word), max_chars)
    ]
    if not words:
        return []

    chunks: list[str] = []
    start = 0
    while start < len(words):
        end = start
        char_count = 0
        while end < len(words):
            next_size = len(words[end]) + (1 if end > start else 0)
            if end > start and char_count + next_size > max_chars:
                break
            char_count += next_size
            end += 1

        chunks.append(" ".join(words[start:end]))
        if end == len(words):
            break

        next_start = end
        overlap_size = 0
        while next_start > start and overlap_size < overlap_chars:
            next_start -= 1
            overlap_size += len(words[next_start]) + 1
        start = max(start + 1, next_start)
    return chunks
