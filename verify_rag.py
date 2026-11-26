from fastapi.testclient import TestClient
from backend.main import app

with TestClient(app) as client:
    health = client.get('/api/health')
    print('Health status:', health.status_code, health.json())

    doc_content = """Groundwork AI Platform:
Groundwork is a state-of-the-art local Retrieval-Augmented Generation application.
Key Features:
1. Fast local embeddings using on-device neural vectors.
2. Grounded question answering with precise citations [S1], [S2].
3. Works completely privately with zero document leakage.
Lead Engineer: Sumeet
Status: Operational and verified.
"""
    upload_res = client.post(
        '/api/documents',
        files={'file': ('groundwork_manual.txt', doc_content.encode('utf-8'), 'text/plain')}
    )
    print('Upload result:', upload_res.status_code, upload_res.json())

    chat_res = client.post(
        '/api/chat',
        json={'question': 'Who is the lead engineer of Groundwork and what are its key features?'}
    )
    print('Chat status code:', chat_res.status_code)
    data = chat_res.json()
    print('\n=== RAG GENERATED ANSWER ===')
    print(data.get('answer'))
    print('\n=== CITATIONS ===')
    for src in data.get('sources', []):
        print(f"[{src['citation_id']}] {src['filename']} - score: {src['score']}")
