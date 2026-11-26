export interface DocumentRecord {
  id: string
  filename: string
  content_type: string
  size_bytes: number
  chunk_count: number
  created_at: string
}

export interface SourceCitation {
  citation_id: string
  document_id: string
  filename: string
  chunk_index: number
  excerpt: string
  score: number
}

export interface ConversationRecord {
  id: string
  title: string
  created_at: string
  updated_at: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
  sources: SourceCitation[]
}

export interface HealthStatus {
  status: 'ready' | 'setup_required'
  model: string
  configured: boolean
  document_count: number
}

export interface ChatResponse {
  conversation_id: string
  message_id: string
  answer: string
  sources: SourceCitation[]
}
