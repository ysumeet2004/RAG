# Groundwork

Groundwork is a source-grounded research workspace: add your own documents, ask questions in plain language, and inspect the excerpts behind every answer. It is built as a portfolio-quality RAG project with a React + TypeScript frontend and a FastAPI backend.

## What it does

- Ingests PDF, DOCX, TXT, and Markdown files (up to 20 MB each).
- Extracts text, splits it into overlapping chunks, creates embeddings, and stores chunks and vectors in SQLite.
- Retrieves the most relevant chunks with cosine similarity and supplies them to an OpenAI-compatible chat model.
- Instructs the model to answer only from retrieved evidence and cite source markers; the UI shows the exact retrieved excerpts.
- Persists documents, conversations, and messages locally.
- Supports an OpenAI-compatible endpoint, including local endpoints such as Ollama.

The original files and application database stay in the local workspace. Extracted text is sent to the configured AI provider for embeddings and answer generation; use a trusted provider and review its data-retention terms before uploading sensitive documents.

## Architecture

```mermaid
flowchart LR
    U[PDF / DOCX / TXT / Markdown] --> P[Text extraction]
    P --> C[Overlapping chunks]
    C --> E[Embedding API]
    E --> D[(SQLite documents + vectors)]
    Q[Question] --> QE[Query embedding]
    QE --> R[Cosine-similarity retrieval]
    D --> R
    R --> G[Grounded chat completion]
    G --> A[Answer + source excerpts]
```

The API exposes `/api/documents`, `/api/chat`, `/api/conversations`, and `/api/health`. Interactive OpenAPI documentation is available at `/docs` while the API is running.

## Run locally

Requirements: Node.js 20.19+ or 22.12+, Python 3.11+, and an OpenAI-compatible chat + embedding provider.

1. Copy `.env.example` to `.env` and set `AI_API_KEY`. The key stays on the backend and is never sent to the browser. For OpenAI, the example models work as a starting point. For an OpenAI-compatible local server, set `AI_BASE_URL`, `AI_API_KEY`, `CHAT_MODEL`, and `EMBEDDING_MODEL` to values supported by that server.
2. Start the API from the project root:

   ```powershell
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   py -m pip install -r backend\requirements.txt
   py -m uvicorn backend.main:app --reload --port 8000
   ```

3. In a second terminal, install frontend dependencies and start Vite:

   ```powershell
   npm install
   npm run dev
   ```

4. Open the local URL printed by Vite. The API docs are available at `http://localhost:8000/docs`.

The app can start without provider credentials so the workspace shell is visible, but indexing and chat require a configured provider. The SQLite database is created at `data/groundwork.db` on first API startup.

## Verify

```powershell
py -m pip install -r backend\requirements.txt
py -m pytest backend\tests
npm run build
```

## Design notes

- The API keeps provider secrets server-side and validates file extensions, size, and extracted text before indexing.
- Source text is treated as untrusted context in the generation prompt.
- The RAG path is intentionally inspectable: ingestion → chunking → embeddings → cosine retrieval → cited generation.
- SQLite is a convenient single-user development store. For a multi-user deployment, add authentication, request quotas, durable object storage, migrations, and a vector database such as PostgreSQL with pgvector.
