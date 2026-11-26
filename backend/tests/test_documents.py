import pytest

from backend.services.documents import DocumentParseError, chunk_text, extract_text


def test_extract_text_normalizes_utf8_text() -> None:
    assert extract_text("notes.txt", b"\xef\xbb\xbf  Research notes \r\n\n  second line ") == "Research notes\n\nsecond line"


def test_extract_text_rejects_unsupported_and_empty_files() -> None:
    with pytest.raises(DocumentParseError, match="Supported file types"):
        extract_text("notes.exe", b"no")
    with pytest.raises(DocumentParseError, match="empty"):
        extract_text("notes.txt", b"")


def test_chunk_text_keeps_order_and_overlap() -> None:
    words = [f"word{index:03}" for index in range(90)]
    chunks = chunk_text(" ".join(words), max_chars=120, overlap_chars=25)

    assert len(chunks) > 1
    assert chunks[0].startswith("word000")
    assert chunks[-1].endswith("word089")
    assert all(
        set(chunks[index].split()[-2:]) & set(chunks[index + 1].split()[:3])
        for index in range(len(chunks) - 1)
    )


def test_chunk_text_splits_unbroken_long_tokens() -> None:
    chunks = chunk_text("x" * 25, max_chars=8, overlap_chars=2)

    assert chunks == ["x" * 8, "x" * 8, "x" * 8, "x"]
