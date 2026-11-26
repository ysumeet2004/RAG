import json

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from backend.database import Base
from backend.models import Chunk, Document
from backend.services import rag


def test_retrieval_ranks_matching_chunks_and_limits_results(monkeypatch) -> None:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    with Session(engine) as db:
        first_document = Document(
            id="doc-1",
            filename="close.txt",
            content_type="text/plain",
            size_bytes=1,
            chunk_count=1,
        )
        second_document = Document(
            id="doc-2",
            filename="distant.txt",
            content_type="text/plain",
            size_bytes=1,
            chunk_count=1,
        )
        db.add_all(
            [
                first_document,
                second_document,
                Chunk(
                    id="chunk-1",
                    document_id=first_document.id,
                    chunk_index=0,
                    text="Relevant evidence",
                    embedding_json=json.dumps([0.9, 0.1]),
                ),
                Chunk(
                    id="chunk-2",
                    document_id=second_document.id,
                    chunk_index=0,
                    text="Less relevant evidence",
                    embedding_json=json.dumps([0.0, 1.0]),
                ),
            ]
        )
        db.commit()
        monkeypatch.setattr(rag, "embed_texts", lambda texts: [[1.0, 0.0] for _ in texts])

        results = rag.retrieve_chunks(db, "relevant", limit=1)

        assert [result.filename for result in results] == ["close.txt"]
        assert results[0].score > 0.9
    Base.metadata.drop_all(bind=engine)
    engine.dispose()
