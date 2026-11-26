import json
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from .config import settings
from .database import Base, engine, get_db
from .models import Chunk, Conversation, Document, Message
from .schemas import (
    ChatRequest,
    ChatResponse,
    ConversationResponse,
    DocumentResponse,
    MessageResponse,
    SourceCitation,
)
from .services.documents import (
    MAX_UPLOAD_BYTES,
    DocumentParseError,
    chunk_text,
    extract_text,
)
from .services.rag import (
    ProviderNotConfiguredError,
    ProviderUnavailableError,
    embed_texts,
    generate_answer,
    make_citations,
    retrieve_chunks,
)

@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="Groundwork API",
    description="A source-grounded research workspace.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
)


def require_provider() -> None:
    if not settings.ai_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Configure AI_API_KEY in the backend .env file before indexing or asking questions.",
        )


def serialize_message(message: Message) -> MessageResponse:
    return MessageResponse(
        id=message.id,
        role=message.role,
        content=message.content,
        created_at=message.created_at,
        sources=[SourceCitation(**source) for source in json.loads(message.sources_json)],
    )


@app.get("/api/health")
def health(db: Session = Depends(get_db)) -> dict[str, object]:
    configured = bool(settings.ai_api_key)
    return {
        "status": "ready" if configured else "setup_required",
        "model": settings.chat_model,
        "configured": configured,
        "document_count": db.query(Document).count(),
    }


@app.get("/api/documents", response_model=list[DocumentResponse])
def list_documents(db: Session = Depends(get_db)) -> list[Document]:
    return db.query(Document).order_by(Document.created_at.desc()).all()


@app.post("/api/documents", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
def upload_document(file: UploadFile = File(...), db: Session = Depends(get_db)) -> Document:
    require_provider()
    filename = (file.filename or "").replace("\\", "/").split("/")[-1].strip()
    if not filename:
        raise HTTPException(status_code=400, detail="A filename is required.")
    content = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Files must be 20 MB or smaller.")

    try:
        text = extract_text(filename, content)
    except DocumentParseError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    chunks = chunk_text(text)
    if not chunks:
        raise HTTPException(status_code=422, detail="No readable text was found in this file.")
    try:
        embeddings = embed_texts(chunks)
    except ProviderNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ProviderUnavailableError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    if len(embeddings) != len(chunks):
        raise HTTPException(status_code=502, detail="The AI provider returned an incomplete embedding response. Please retry.")

    document = Document(
        id=str(uuid.uuid4()),
        filename=filename[:255],
        content_type=file.content_type or "application/octet-stream",
        size_bytes=len(content),
        chunk_count=len(chunks),
    )
    db.add(document)
    for index, (chunk_text_value, embedding) in enumerate(zip(chunks, embeddings, strict=True)):
        db.add(
            Chunk(
                id=str(uuid.uuid4()),
                document_id=document.id,
                chunk_index=index,
                text=chunk_text_value,
                embedding_json=json.dumps(embedding),
            )
        )
    db.commit()
    db.refresh(document)
    return document


@app.delete("/api/documents/{document_id}")
def delete_document(document_id: str, db: Session = Depends(get_db)) -> dict[str, bool]:
    document = db.get(Document, document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Source not found.")
    db.query(Chunk).filter(Chunk.document_id == document_id).delete(synchronize_session=False)
    db.delete(document)
    db.commit()
    return {"deleted": True}


@app.get("/api/conversations", response_model=list[ConversationResponse])
def list_conversations(db: Session = Depends(get_db)) -> list[Conversation]:
    return db.query(Conversation).order_by(Conversation.updated_at.desc()).limit(50).all()


@app.get("/api/conversations/{conversation_id}/messages", response_model=list[MessageResponse])
def list_messages(conversation_id: str, db: Session = Depends(get_db)) -> list[MessageResponse]:
    if db.get(Conversation, conversation_id) is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    messages = (
        db.query(Message)
        .filter(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.asc())
        .all()
    )
    return [serialize_message(message) for message in messages]


@app.post("/api/chat", response_model=ChatResponse)
def chat(request: ChatRequest, db: Session = Depends(get_db)) -> ChatResponse:
    require_provider()
    if db.query(Document).count() == 0:
        raise HTTPException(status_code=409, detail="Add at least one source before asking a question.")

    conversation = None
    history: list[dict[str, str]] = []
    if request.conversation_id:
        conversation = db.get(Conversation, request.conversation_id)
        if conversation is None:
            raise HTTPException(status_code=404, detail="Conversation not found.")
        previous_messages = (
            db.query(Message)
            .filter(Message.conversation_id == conversation.id)
            .order_by(Message.created_at.desc())
            .limit(8)
            .all()
        )
        history = [
            {"role": message.role, "content": message.content}
            for message in reversed(previous_messages)
            if message.role in {"user", "assistant"}
        ]

    try:
        retrieved = retrieve_chunks(db, request.question.strip())
        citations = make_citations(retrieved)
        answer = generate_answer(request.question.strip(), retrieved, history)
    except ProviderNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ProviderUnavailableError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    now = datetime.now(timezone.utc)
    if conversation is None:
        question = request.question.strip()
        conversation = Conversation(
            id=str(uuid.uuid4()),
            title=question[:117] + ("…" if len(question) > 117 else ""),
            created_at=now,
            updated_at=now,
        )
        db.add(conversation)
    else:
        conversation.updated_at = now

    user_message = Message(
        id=str(uuid.uuid4()),
        conversation_id=conversation.id,
        role="user",
        content=request.question.strip(),
        sources_json="[]",
        created_at=now,
    )
    assistant_message = Message(
        id=str(uuid.uuid4()),
        conversation_id=conversation.id,
        role="assistant",
        content=answer,
        sources_json=json.dumps(citations),
        created_at=now + timedelta(microseconds=1),
    )
    db.add_all([user_message, assistant_message])
    db.commit()
    return ChatResponse(
        conversation_id=conversation.id,
        message_id=assistant_message.id,
        answer=answer,
        sources=[SourceCitation(**source) for source in citations],
    )
