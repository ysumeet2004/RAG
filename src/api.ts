import type {
  ChatMessage,
  ChatResponse,
  ConversationRecord,
  DocumentRecord,
  HealthStatus,
} from './types'

const API_BASE = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/$/, '')

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init)
  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = (await response.json()) as { detail?: string }
      if (body.detail) message = body.detail
    } catch {
      // The response body may not contain JSON.
    }
    throw new Error(message)
  }
  return response.json() as Promise<T>
}

export const api = {
  health: () => request<HealthStatus>('/health'),
  documents: () => request<DocumentRecord[]>('/documents'),
  conversations: () => request<ConversationRecord[]>('/conversations'),
  messages: (conversationId: string) =>
    request<ChatMessage[]>(`/conversations/${conversationId}/messages`),
  upload: (file: File) => {
    const body = new FormData()
    body.append('file', file)
    return request<DocumentRecord>('/documents', { method: 'POST', body })
  },
  removeDocument: (documentId: string) =>
    request<{ deleted: boolean }>(`/documents/${documentId}`, { method: 'DELETE' }),
  chat: (question: string, conversationId?: string) =>
    request<ChatResponse>('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, conversation_id: conversationId ?? null }),
    }),
}
