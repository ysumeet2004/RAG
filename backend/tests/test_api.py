from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from backend import main
from backend.database import Base, get_db
from backend.services import rag


@pytest.fixture()
def client(monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    testing_session = sessionmaker(bind=test_engine, autoflush=False, expire_on_commit=False)
    Base.metadata.create_all(bind=test_engine)

    def override_get_db() -> Generator[Session, None, None]:
        db = testing_session()
        try:
            yield db
        finally:
            db.close()

    main.app.dependency_overrides[get_db] = override_get_db
    monkeypatch.setattr(main.settings, "ai_api_key", "test-key")
    monkeypatch.setattr(main, "embed_texts", lambda texts: [[1.0, 0.0] for _ in texts])
    monkeypatch.setattr(rag, "embed_texts", lambda texts: [[1.0, 0.0] for _ in texts])
    monkeypatch.setattr(main, "generate_answer", lambda question, chunks, history: "Grounded answer [S1].")
    with TestClient(main.app) as test_client:
        yield test_client
    main.app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()


def test_upload_chat_and_load_citations(client: TestClient) -> None:
    upload = client.post(
        "/api/documents",
        files={"file": ("research.txt", b"Retrieval augmented generation combines search with language models.", "text/plain")},
    )
    assert upload.status_code == 201
    assert upload.json()["chunk_count"] == 1

    answer = client.post("/api/chat", json={"question": "What is retrieval augmented generation?"})
    assert answer.status_code == 200
    assert answer.json()["answer"] == "Grounded answer [S1]."
    assert answer.json()["sources"][0]["filename"] == "research.txt"
    assert answer.json()["sources"][0]["citation_id"] == "S1"

    history = client.get(f"/api/conversations/{answer.json()['conversation_id']}/messages")
    assert [message["role"] for message in history.json()] == ["user", "assistant"]
    assert history.json()[1]["sources"][0]["filename"] == "research.txt"


def test_chat_requires_a_source_and_rejects_invalid_file(client: TestClient) -> None:
    no_source = client.post("/api/chat", json={"question": "Anything?"})
    assert no_source.status_code == 409
    blank_question = client.post("/api/chat", json={"question": "   "})
    assert blank_question.status_code == 422

    invalid_upload = client.post(
        "/api/documents",
        files={"file": ("malware.exe", b"not a supported document", "application/octet-stream")},
    )
    assert invalid_upload.status_code == 422


def test_delete_document_removes_it_from_retrieval(client: TestClient) -> None:
    upload = client.post(
        "/api/documents",
        files={"file": ("notes.md", b"A small note about source grounded answers.", "text/markdown")},
    )
    document_id = upload.json()["id"]

    deleted = client.delete(f"/api/documents/{document_id}")
    assert deleted.json() == {"deleted": True}
    assert client.get("/api/documents").json() == []
