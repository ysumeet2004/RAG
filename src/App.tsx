import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  File,
  FileText,
  FileType2,
  List,
  LoaderCircle,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sun,
  MessageSquareText,
  Plus,
  Search,
  Sparkles,
  SplitSquareHorizontal,
  Upload,
  X,
} from 'lucide-react'
import {
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { api } from './api'
import type {
  ChatMessage,
  ConversationRecord,
  DocumentRecord,
  HealthStatus,
  SourceCitation,
} from './types'

const suggestions = [
  { Icon: List,                   title: 'Key takeaways',  prompt: 'What are the key takeaways from my documents?' },
  { Icon: SplitSquareHorizontal,  title: 'Compare ideas',  prompt: 'Compare the main ideas across my documents.' },
  { Icon: Search,                 title: 'Quick summary',  prompt: 'Give me a concise summary of my sources.' },
]

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatRelativeDate(value: string) {
  const timestamp = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`
  const date = new Date(timestamp)
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function FileKind({ name }: { name: string }) {
  const extension = name.split('.').pop()?.toLowerCase()
  if (extension === 'pdf') return <FileType2 size={16} aria-hidden="true" />
  if (extension === 'docx') return <FileText size={16} aria-hidden="true" />
  return <File size={16} aria-hidden="true" />
}

function CitationCard({ citation, highlighted }: { citation: SourceCitation; highlighted?: boolean }) {
  const matchPercent = Math.max(0, Math.min(100, Math.round(citation.score * 100)))
  return (
    <div className={`citation-card ${highlighted ? 'is-highlighted' : ''}`}>
      <div className="citation-heading">
        <span className="citation-number">[{citation.citation_id}]</span>
        <span className="citation-name" title={citation.filename}>{citation.filename}</span>
        <span className="citation-location">Part {citation.chunk_index + 1} · {matchPercent}% match</span>
      </div>
      <p>{citation.excerpt}</p>
    </div>
  )
}

function renderContentWithCitations(
  content: string,
  sources: SourceCitation[],
  onSelectCitation: (citationId: string) => void,
  showTooltips: boolean,
) {
  if (!sources.length) return content
  const sourceMap = new Map(sources.map((s) => [s.citation_id, s]))
  const parts = content.split(/(\[S\d+\])/g)
  return parts.map((part, index) => {
    const match = /^\[(S\d+)\]$/.exec(part)
    if (!match) return part
    const citation = sourceMap.get(match[1])
    if (!citation) return part
    return (
      <span className="inline-citation-wrap" key={`${match[1]}-${index}`}>
        <button
          type="button"
          className="inline-citation"
          onClick={() => onSelectCitation(citation.citation_id)}
          aria-label={`Inspect source ${citation.citation_id}: ${citation.filename}`}
        >
          {citation.citation_id}
        </button>
        {showTooltips && (
          <span className="citation-tooltip" role="tooltip">
            <strong>{citation.citation_id} · {citation.filename}</strong>
            <span>{citation.excerpt}</span>
          </span>
        )}
      </span>
    )
  })
}

function MessageBubble({ message, autoExpandSources, showTooltips }: { message: ChatMessage; autoExpandSources: boolean; showTooltips: boolean }) {
  const isAssistant = message.role === 'assistant'
  const [sourcesOpen, setSourcesOpen] = useState(autoExpandSources)
  const [activeCitationId, setActiveCitationId] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard may be unavailable in insecure contexts.
    }
  }

  const handleSelectCitation = (citationId: string) => {
    setSourcesOpen(true)
    setActiveCitationId(citationId)
  }

  return (
    <article className={`message-row ${isAssistant ? 'assistant-row' : 'user-row'}`}>
      {isAssistant && (
        <div className="assistant-mark" aria-hidden="true">
          <Sparkles size={15} />
        </div>
      )}
      <div className="message-content">
        {isAssistant && (
          <div className="message-label-row">
            <div className="message-label">Groundwork</div>
            <button
              type="button"
              className={`copy-answer-btn ${copied ? 'copied' : ''}`}
              onClick={() => void handleCopy()}
              aria-label="Copy answer"
              title="Copy answer"
            >
              {copied ? <Check size={12} /> : <Copy size={12} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        )}
        <div className={`message-bubble ${isAssistant ? 'assistant-bubble' : 'user-bubble'}`}>
          {isAssistant
            ? renderContentWithCitations(message.content, message.sources, handleSelectCitation, showTooltips)
            : message.content}
        </div>
        {isAssistant && message.sources.length > 0 && (
          <div className="sources-block">
            <div className="sources-bar">
              <button
                type="button"
                className="sources-toggle"
                aria-expanded={sourcesOpen}
                onClick={() => setSourcesOpen((open) => !open)}
              >
                {sourcesOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                <span>Sources</span>
                <span className="source-count">{message.sources.length}</span>
              </button>
              {!sourcesOpen && (
                <div className="sources-pills">
                  {message.sources.slice(0, 3).map((citation) => (
                    <button
                      type="button"
                      key={`${citation.document_id}-${citation.chunk_index}`}
                      className="source-pill"
                      onClick={() => handleSelectCitation(citation.citation_id)}
                      title={`${citation.filename} · Part ${citation.chunk_index + 1}`}
                    >
                      <span className="source-pill-id">{citation.citation_id}</span>
                      <span className="source-pill-name">{citation.filename}</span>
                    </button>
                  ))}
                  {message.sources.length > 3 && (
                    <button
                      type="button"
                      className="source-pill-more"
                      onClick={() => setSourcesOpen(true)}
                    >
                      +{message.sources.length - 3} more
                    </button>
                  )}
                </div>
              )}
            </div>
            {sourcesOpen && (
              <div className="citation-list">
                {message.sources.map((citation) => (
                  <CitationCard
                    key={`${citation.document_id}-${citation.chunk_index}`}
                    citation={citation}
                    highlighted={activeCitationId === citation.citation_id}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  )
}

function App() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([])
  const [conversations, setConversations] = useState<ConversationRecord[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [activeConversationId, setActiveConversationId] = useState<string>()
  const [health, setHealth] = useState<HealthStatus>()
  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [helpOpen, setHelpOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(() => localStorage.getItem('gw-sidebar') !== 'false')
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    localStorage.getItem('gw-theme') === 'dark' ? 'dark' : 'light'
  )
  const [autoExpandSources, setAutoExpandSources] = useState(() => localStorage.getItem('gw-auto-sources') === 'true')
  const [showTooltips, setShowTooltips] = useState(() => localStorage.getItem('gw-tooltips') !== 'false')
  const fileInput = useRef<HTMLInputElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const messageEnd = useRef<HTMLDivElement>(null)

  const refreshWorkspace = useCallback(async () => {
    const [healthResult, documentResult, conversationResult] = await Promise.all([
      api.health(),
      api.documents(),
      api.conversations(),
    ])
    setHealth(healthResult)
    setDocuments(documentResult)
    setConversations(conversationResult)
  }, [])

  useEffect(() => {
    void refreshWorkspace()
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not connect to the API.'))
      .finally(() => setLoading(false))
  }, [refreshWorkspace])

  useEffect(() => {
    messageEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, sending])

  const startNewChat = () => {
    setActiveConversationId(undefined)
    setMessages([])
    setQuestion('')
    setError('')
    setNotice('')
    composer.current?.focus()
  }

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('gw-theme', theme)
  }, [theme])

  useEffect(() => {
    localStorage.setItem('gw-sidebar', String(sidebarOpen))
  }, [sidebarOpen])

  useEffect(() => {
    localStorage.setItem('gw-auto-sources', String(autoExpandSources))
  }, [autoExpandSources])

  useEffect(() => {
    localStorage.setItem('gw-tooltips', String(showTooltips))
  }, [showTooltips])

  useEffect(() => {
    const handleShortcut = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        startNewChat()
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault()
        setSidebarOpen((open) => !open)
      } else if (event.key === 'Escape') {
        setSettingsOpen(false)
        setHelpOpen(false)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  const openConversation = async (conversation: ConversationRecord) => {
    setActiveConversationId(conversation.id)
    setError('')
    setNotice('')
    try {
      setMessages(await api.messages(conversation.id))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load this conversation.')
    }
  }

  const uploadFiles = async (files: FileList | File[]) => {
    const selected = Array.from(files)
    if (selected.length === 0) return
    setError('')
    setNotice('')
    setUploading(true)
    try {
      const results = await Promise.allSettled(selected.map((file) => api.upload(file)))
      const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected')
      const succeeded = results.length - failures.length
      if (succeeded > 0) await refreshWorkspace()
      if (failures.length > 0) {
        const reason = failures[0].reason
        const details = reason instanceof Error ? reason.message : 'One or more sources could not be added.'
        setError(succeeded > 0 ? `${succeeded} source(s) added; ${failures.length} failed: ${details}` : details)
      } else {
        setNotice(`${selected.length === 1 ? 'Source added' : `${selected.length} sources added`} to your library.`)
      }
    } catch (cause) {
      setError(cause instanceof Error ? `Sources were added, but the library could not refresh: ${cause.message}` : 'Sources were added, but the library could not refresh.')
    } finally {
      setUploading(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const onFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) void uploadFiles(event.target.files)
  }

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    setDragging(false)
    void uploadFiles(event.dataTransfer.files)
  }

  const removeDocument = async (document: DocumentRecord) => {
    setError('')
    setNotice('')
    try {
      await api.removeDocument(document.id)
      await refreshWorkspace()
      setNotice(`“${document.filename}” removed from your library.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not remove that source.')
    }
  }

  const sendMessage = async (value = question) => {
    const text = value.trim()
    if (!text || sending) return
    setQuestion('')
    setError('')
    setNotice('')
    setSending(true)
    const optimisticMessage: ChatMessage = {
      id: `pending-${Date.now()}`,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
      sources: [],
    }
    setMessages((current) => [...current, optimisticMessage])
    try {
      const response = await api.chat(text, activeConversationId)
      const answer: ChatMessage = {
        id: response.message_id,
        role: 'assistant',
        content: response.answer,
        created_at: new Date().toISOString(),
        sources: response.sources,
      }
      setActiveConversationId(response.conversation_id)
      setMessages((current) => [...current, answer])
      await refreshWorkspace()
    } catch (cause) {
      setMessages((current) => current.filter((message) => message.id !== optimisticMessage.id))
      setError(cause instanceof Error ? cause.message : 'The answer could not be generated.')
    } finally {
      setSending(false)
    }
  }

  const submitQuestion = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void sendMessage()
  }

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void sendMessage()
    }
  }

  const visibleDocuments = documents.filter((document) =>
    document.filename.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const isReady = health?.configured ?? false

  return (
    <div className={`app-shell ${dragging ? 'is-dragging' : ''} ${sidebarOpen ? '' : 'sidebar-collapsed'}`} onDragOver={(event) => {
      event.preventDefault()
      setDragging(true)
    }} onDragLeave={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
    }} onDrop={onDrop}>
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="Groundwork home">
          <span className="brand-mark"><span /></span>
          <span className="brand-name">groundwork<span className="brand-period">.</span></span>
        </a>

        <div className="workspace-switcher">
          <span className="workspace-avatar">G</span>
          <span className="workspace-name">Personal workspace</span>
          <ChevronDown size={14} className="muted-icon" />
        </div>

        <button className="new-chat-button" onClick={startNewChat}>
          <Plus size={16} />
          <span>New conversation</span>
          <span className="shortcut">Ctrl K</span>
        </button>

        <div className="sidebar-section conversation-section">
          <div className="section-heading">RECENT</div>
          <div className="conversation-list">
            {conversations.length === 0 && (
              <div className="empty-sidebar">Your conversations will show up here.</div>
            )}
            {conversations.map((conversation) => (
              <button
                key={conversation.id}
                className={`conversation-link ${activeConversationId === conversation.id ? 'active' : ''}`}
                onClick={() => void openConversation(conversation)}
                title={`${conversation.title} · ${formatRelativeDate(conversation.updated_at)}`}
              >
                <MessageSquareText size={15} />
                <span>{conversation.title}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="sidebar-bottom">
          <div className="sidebar-section">
            <div className="section-heading library-heading">
              <span>YOUR LIBRARY</span>
              <button className="icon-button small" aria-label="Add source" onClick={() => fileInput.current?.click()}>
                <Plus size={15} />
              </button>
            </div>
            <div className="library-tools">
              <div className="library-search">
                <Search size={14} />
                <input
                  aria-label="Search sources"
                  placeholder="Find a source..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                {query && (
                  <button className="clear-search" aria-label="Clear source search" onClick={() => setQuery('')}>
                    <X size={13} />
                  </button>
                )}
              </div>
              <div className="document-list">
                {loading ? (
                  <div className="library-state"><LoaderCircle size={14} className="spin" /> Loading sources</div>
                ) : visibleDocuments.length === 0 ? (
                  <div className="library-state">
                    {documents.length === 0 ? 'No sources yet' : 'No matching sources'}
                  </div>
                ) : (
                  visibleDocuments.map((document) => (
                    <div className="document-item" key={document.id} title={`${document.filename} · ${formatBytes(document.size_bytes)}`}>
                      <span className="document-icon"><FileKind name={document.filename} /></span>
                      <span className="document-name">{document.filename}</span>
                      <button
                        className="icon-button remove-document"
                        aria-label={`Remove ${document.filename}`}
                        title="Remove source"
                        onClick={() => void removeDocument(document)}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
            <button className="add-source-button" onClick={() => fileInput.current?.click()} disabled={uploading}>
              {uploading ? <LoaderCircle size={15} className="spin" /> : <Upload size={15} />}
              <span>{uploading ? 'Adding sources…' : 'Add a source'}</span>
              {!uploading && <span className="add-source-plus"><Plus size={14} /></span>}
            </button>
            <input
              ref={fileInput}
              className="visually-hidden"
              type="file"
              accept=".pdf,.docx,.txt,.md"
              multiple
              onChange={onFileInput}
            />
          </div>

          <div className="profile-card">
            <div className="profile-avatar">G</div>
            <div className="profile-copy">
              <strong>Workspace owner</strong>
              <span>Personal workspace</span>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open settings"
              title="Settings"
            >
              <Settings size={15} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-button sidebar-toggle-btn"
              onClick={() => setSidebarOpen((open) => !open)}
              aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
              title={sidebarOpen ? 'Hide sidebar (Ctrl+B)' : 'Show sidebar (Ctrl+B)'}
            >
              {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
            </button>
            <div className="breadcrumbs">
            <span>Workspace</span>
            <span className="breadcrumb-divider">/</span>
            <strong>{activeConversationId ? 'Conversation' : 'New conversation'}</strong>
            </div>
          </div>
          <div className="topbar-actions">
            <div className={`connection-status ${isReady ? 'connected' : 'needs-setup'}`}>
              <span className="status-dot" />
              <span>{isReady ? 'AI ready' : 'Setup needed'}</span>
            </div>
            <button
              type="button"
              className="icon-button topbar-icon-btn"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              title={theme === 'light' ? 'Dark mode' : 'Light mode'}
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>
            <button
              type="button"
              className="icon-button topbar-icon-btn"
              onClick={() => setSettingsOpen(true)}
              aria-label="Workspace settings"
              title="Settings"
            >
              <Settings size={15} />
            </button>
            <div className="help-menu-wrap">
              <button
                className="topbar-help"
                title="Answers are grounded in your uploaded sources"
                aria-expanded={helpOpen}
                onClick={() => setHelpOpen((open) => !open)}
              >
                How it works <ChevronDown size={13} />
              </button>
              {helpOpen && (
                <div className="help-popover" role="dialog" aria-label="How Groundwork works">
                  <button className="icon-button help-close" aria-label="Close explanation" onClick={() => setHelpOpen(false)}><X size={14} /></button>
                  <strong>From source to answer</strong>
                  <ol>
                    <li>Your files are extracted and split into overlapping passages.</li>
                    <li>Each passage is embedded and matched to your question.</li>
                    <li>The answer is generated from the best matches, with excerpts you can check.</li>
                  </ol>
                  <span>Original files stay local; text is sent to your configured provider for processing.</span>
                </div>
              )}
            </div>
          </div>
        </header>

        <section className="content-area">
          {messages.length === 0 ? (
            <div className="welcome-view">
              <div className="hero-rings" aria-hidden="true">
                <svg viewBox="0 0 500 500" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <circle cx="250" cy="250" r="80"  stroke="currentColor" strokeWidth="1"/>
                  <circle cx="250" cy="250" r="150" stroke="currentColor" strokeWidth="1"/>
                  <circle cx="250" cy="250" r="220" stroke="currentColor" strokeWidth="1"/>
                  <circle cx="250" cy="250" r="290" stroke="currentColor" strokeWidth="1"/>
                  <circle cx="250" cy="250" r="360" stroke="currentColor" strokeWidth="1"/>
                </svg>
              </div>
              <div className="hero-content">
                <h1>
                  Ask your documents.<br />
                  <em>
                    Get cited answers.{documents.length > 0 && <span className="hero-badge">{documents.length}</span>}
                  </em>
                </h1>
                <p className="welcome-description">
                  Upload PDFs, Word files, or Markdown, then ask in plain language. Every answer links back to{' '}
                  <span className="desc-highlight">the passage it came from</span>.
                </p>
                <div className="suggestion-chips">
                  {suggestions.map(({ Icon, title, prompt }) => (
                    <button className="suggestion-chip" key={title} onClick={() => {
                      if (documents.length === 0) {
                        setError('Add at least one source before asking a question.')
                        return
                      }
                      void sendMessage(prompt)
                    }}>
                      <Icon size={13} aria-hidden="true" />
                      {title}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="conversation-view">
              <div className="conversation-header">
                <div>
                  <div className="conversation-eyebrow">YOUR KNOWLEDGE, IN CONTEXT</div>
                  <h1>{conversations.find((item) => item.id === activeConversationId)?.title ?? 'A new conversation'}</h1>
                </div>
                <button className="subtle-button" onClick={startNewChat}><Plus size={15} /> New chat</button>
              </div>
              <div className="message-list">
                {messages.map((message) => <MessageBubble key={message.id} message={message} autoExpandSources={autoExpandSources} showTooltips={showTooltips} />)}
                {sending && (
                  <div className="message-row assistant-row">
                    <div className="assistant-mark"><Sparkles size={15} /></div>
                    <div className="message-content">
                      <div className="message-label">Groundwork</div>
                      <div className="typing-indicator"><span /><span /><span /></div>
                    </div>
                  </div>
                )}
                <div ref={messageEnd} />
              </div>
            </div>
          )}
        </section>

        <div className="composer-wrap">
          {(error || notice || (health && !health.configured)) && (
            <div className={`feedback-banner ${error ? 'error-banner' : notice ? 'success-banner' : 'setup-banner'}`} role={error ? 'alert' : 'status'}>
              {error ? <X size={15} /> : notice ? <Check size={15} /> : <Sparkles size={15} />}
              <span>
                {error || notice || 'Copy .env.example to .env and set AI_API_KEY to enable embeddings and grounded answers.'}
              </span>
              {(error || notice) && <button className="icon-button" aria-label="Dismiss message" onClick={() => { setError(''); setNotice('') }}><X size={14} /></button>}
            </div>
          )}
          <form className="composer" onSubmit={submitQuestion}>
            <textarea
              ref={composer}
              aria-label="Ask your sources"
              placeholder={documents.length ? 'Ask anything about your sources…' : 'Add a source to start asking questions…'}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={onComposerKeyDown}
              rows={1}
              disabled={sending}
            />
            <div className="composer-footer">
              <div className="composer-hint">
                <span className="hint-sparkle"><Sparkles size={13} /></span>
                Grounded in {documents.length} {documents.length === 1 ? 'source' : 'sources'}
                <span className="hint-divider">·</span>
                <span>Answers include citations</span>
              </div>
              <button className="send-button" type="submit" disabled={!question.trim() || sending || documents.length === 0 || !isReady} aria-label="Send message">
                {sending ? <LoaderCircle size={17} className="spin" /> : <ArrowUp size={17} />}
              </button>
            </div>
          </form>
          <div className="disclaimer">Groundwork can make mistakes. Check the cited sources for important decisions.</div>
        </div>
      </main>

      {dragging && (
        <div className="drop-overlay">
          <div className="drop-card"><Upload size={24} /><strong>Drop your sources here</strong><span>PDF, DOCX, TXT, or Markdown · 20 MB max</span></div>
        </div>
      )}
      {uploading && (
        <div className="upload-toast"><LoaderCircle size={15} className="spin" /> Reading and indexing your sources…</div>
      )}
      {settingsOpen && (
        <div className="settings-backdrop" onClick={() => setSettingsOpen(false)}>
          <div className="settings-modal" role="dialog" aria-modal="true" aria-label="Workspace settings" onClick={(e) => e.stopPropagation()}>
            <div className="settings-header">
              <strong>Workspace settings</strong>
              <button type="button" className="icon-button" aria-label="Close settings" onClick={() => setSettingsOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="settings-body">
              <div className="settings-group">
                <div className="settings-group-title">Appearance</div>
                <div className="settings-row">
                  <div>
                    <strong>Theme</strong>
                    <span>Switch between light and dark surfaces</span>
                  </div>
                  <div className="theme-segmented" role="group" aria-label="Color theme">
                    <button
                      type="button"
                      className={theme === 'light' ? 'active' : ''}
                      onClick={() => setTheme('light')}
                    >
                      <Sun size={13} /> Light
                    </button>
                    <button
                      type="button"
                      className={theme === 'dark' ? 'active' : ''}
                      onClick={() => setTheme('dark')}
                    >
                      <Moon size={13} /> Dark
                    </button>
                  </div>
                </div>
              </div>

              <div className="settings-group">
                <div className="settings-group-title">Reading & Citations</div>
                <label className="settings-row settings-toggle-row">
                  <div>
                    <strong>Auto-expand sources</strong>
                    <span>Show full source excerpts under every new answer</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoExpandSources}
                    onChange={(e) => setAutoExpandSources(e.target.checked)}
                  />
                </label>
                <label className="settings-row settings-toggle-row">
                  <div>
                    <strong>Inline citation previews</strong>
                    <span>Show excerpt tooltip when hovering [S1] badges</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={showTooltips}
                    onChange={(e) => setShowTooltips(e.target.checked)}
                  />
                </label>
              </div>

              <div className="settings-group">
                <div className="settings-group-title">Workspace Info</div>
                <div className="settings-meta">
                  <div><span>Model</span><strong>{health?.model ?? 'Not configured'}</strong></div>
                  <div><span>Indexed sources</span><strong>{documents.length}</strong></div>
                  <div><span>Shortcuts</span><strong>Ctrl+K new · Ctrl+B sidebar</strong></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
