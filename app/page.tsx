'use client';

import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import styles from './Chat.module.css';
import { PersonalityMode } from '../types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Message {
  id: number;
  text: string;
  isUser: boolean;
  /** Current node being executed (shown while streaming) */
  nodeLabel?: string;
  /** Final confidence score 0-100 */
  confidenceScore?: number;
  /** Suggested follow-up actions */
  suggestedActions?: string[];
  /** Whether this message is still streaming */
  isStreaming?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function DashboardInterface() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [mode, setMode] = useState<PersonalityMode>('FINANCIAL_ADVISOR');
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatAreaRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to latest message
  useEffect(() => {
    if (chatAreaRef.current) {
      chatAreaRef.current.scrollTop = chatAreaRef.current.scrollHeight;
    }
  }, [messages]);

  // ---------------------------------------------------------------------------
  // File upload
  // ---------------------------------------------------------------------------

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('userId', 'user_123');

    try {
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setMessages((prev) => [
        ...prev,
        {
          id: Date.now(),
          text: `✅ Successfully ingested **${file.name}** into your knowledge base. You can now ask questions about it.`,
          isUser: false,
        },
      ]);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setMessages((prev) => [
        ...prev,
        { id: Date.now(), text: `❌ Upload failed: ${message}`, isUser: false },
      ]);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // ---------------------------------------------------------------------------
  // Chat send
  // ---------------------------------------------------------------------------

  const handleSend = async (queryText?: string) => {
    const userText = queryText ?? inputValue;
    if (!userText.trim() || isLoading) return;

    const userMsgId = Date.now() + Math.random();
    
    // Add user message
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, text: userText, isUser: true },
    ]);
    setInputValue('');
    setIsLoading(true);

    // Add streaming agent message placeholder
    const agentMsgId = Date.now() + Math.random();
    setMessages((prev) => [
      ...prev,
      {
        id: agentMsgId,
        text: '',
        isUser: false,
        nodeLabel: '🧠 Starting agent...',
        isStreaming: true,
      },
    ]);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userText,
          mode,
          userId: 'user_123',
          sessionId: 'session_default',
        }),
      });

      if (!response.ok) throw new Error('Failed to connect to agent');

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (reader) {
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          // Keep any incomplete line in the buffer
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const data = JSON.parse(line);
              handleStreamEvent(agentMsgId, data);
            } catch {
              // Malformed JSON line — skip
            }
          }
        }
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === agentMsgId
            ? { ...msg, text: `❌ Error: ${message}`, isStreaming: false, nodeLabel: undefined }
            : msg
        )
      );
    } finally {
      setIsLoading(false);
      // Ensure streaming flag is cleared
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === agentMsgId ? { ...msg, isStreaming: false } : msg
        )
      );
    }
  };

  // ---------------------------------------------------------------------------
  // Stream event handler
  // ---------------------------------------------------------------------------

  const handleStreamEvent = (msgId: number, data: Record<string, unknown>) => {
    const type = data.type as string;

    setMessages((prev) =>
      prev.map((msg) => {
        if (msg.id !== msgId) return msg;

        switch (type) {
          case 'node_start':
            return { ...msg, nodeLabel: data.label as string };

          case 'token':
            // Since OSS models might stream raw JSON {"message": "..."} we
            // append it, but we'll overwrite it completely when final_text arrives.
            return {
              ...msg,
              text: msg.text + (data.content as string),
              nodeLabel: '✍️ Generating response...',
            };

          case 'final_text':
            return {
              ...msg,
              text: data.text as string,
            };

          case 'tool_start':
            return { ...msg, nodeLabel: `🛠️ Running ${data.tool}...` };

          case 'tool_end':
            return { ...msg, nodeLabel: '✅ Processing results...' };

          case 'confidence':
            return { ...msg, confidenceScore: data.score as number };

          case 'suggestions':
            return { ...msg, suggestedActions: data.actions as string[] };

          case 'done':
            return { ...msg, isStreaming: false, nodeLabel: undefined };

          case 'error':
            return {
              ...msg,
              text: `❌ ${data.message}`,
              isStreaming: false,
              nodeLabel: undefined,
            };

          default:
            return msg;
        }
      })
    );
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSend();
  };

  const handleSuggestedAction = (action: string) => {
    handleSend(action);
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className={styles.container}>
      {/* ── Sidebar ───────────────────────────────────────────────────── */}
      <aside className={styles.sidebar}>
        <div className={styles.brand}>LifeOS AI</div>

        {/* Balance Widget */}
        <div className={styles.widget}>
          <div className={styles.widgetTitle}>
            <svg viewBox="0 0 24 24">
              <path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z" />
            </svg>
            Available Balance
          </div>
          <div className={styles.widgetValue}>₹42,000</div>
          <div className={styles.widgetSubtext}>Safe to spend after upcoming bills</div>
        </div>

        {/* Goal Widget */}
        <div className={styles.widget}>
          <div className={styles.widgetTitle}>
            <svg viewBox="0 0 24 24">
              <path d="M12 2L2 22h20L12 2zm0 3.8l7.5 14.2H4.5L12 5.8zM11 16h2v2h-2v-2zm0-7h2v5h-2V9z" />
            </svg>
            Active Goal
          </div>
          <div className={styles.widgetValue}>₹20,000</div>
          <div className={styles.widgetSubtext}>Saved towards ₹1 Lakh goal</div>
          <div className={styles.goalProgress}>
            <div className={styles.goalFill} />
          </div>
          <div className={styles.goalText}>
            <span>Target: ₹1L in 6m</span>
            <span>20%</span>
          </div>
        </div>

        {/* Subscriptions Widget */}
        <div className={styles.widget}>
          <div className={styles.widgetTitle}>
            <svg viewBox="0 0 24 24">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14H9V8h2v8zm4 0h-2V8h2v8z" />
            </svg>
            Subscriptions
          </div>
          <div className={styles.listItem}>
            <span className={styles.listLabel}>Netflix</span>
            <span className={styles.listValue}>₹649/m</span>
          </div>
          <div className={styles.listItem}>
            <span className={styles.listLabel}>Spotify</span>
            <span className={styles.listValue}>₹119/m</span>
          </div>
          <div className={styles.listItem}>
            <span className={styles.listLabel}>Prime</span>
            <span className={styles.listValue}>₹1499/y</span>
          </div>
        </div>

        {/* Upload Widget */}
        <div className={styles.widget}>
          <div className={styles.widgetTitle}>
            <svg viewBox="0 0 24 24">
              <path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2h12c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" />
            </svg>
            Knowledge Base
          </div>
          <div
            className={`${styles.uploadArea} ${isUploading ? styles.uploading : ''}`}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              type="file"
              accept=".pdf"
              ref={fileInputRef}
              style={{ display: 'none' }}
              onChange={handleFileUpload}
            />
            {isUploading ? (
              <span className={styles.uploadText}>Processing Document...</span>
            ) : (
              <span className={styles.uploadText}>Click to upload PDF</span>
            )}
          </div>
        </div>
      </aside>

      {/* ── Main Chat Area ─────────────────────────────────────────────── */}
      <main className={styles.chatSection}>
        <header className={styles.header}>
          <h1 className={styles.title}>AI Assistant</h1>
          <div className={styles.headerControls}>
            <select
              id="mode-selector"
              className={styles.modeSelector}
              value={mode}
              onChange={(e) => setMode(e.target.value as PersonalityMode)}
            >
              <option value="FINANCIAL_ADVISOR">🏦 Financial Advisor</option>
              <option value="PRODUCTIVITY_COACH">📅 Productivity Coach</option>
              <option value="STRICT_PLANNER">📋 Strict Planner</option>
            </select>
            <div className={styles.statusIndicator}>
              <div className={styles.statusDot} />
              LangGraph Online
            </div>
          </div>
        </header>

        <div className={styles.chatArea} ref={chatAreaRef}>
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`${styles.messageRow} ${msg.isUser ? styles.messageRowUser : styles.messageRowAgent}`}
            >
              <div
                className={`${styles.messageBubble} ${msg.isUser ? styles.messageUser : styles.messageAgent}`}
              >
                {/* Node status panel (shown while streaming) */}
                {!msg.isUser && msg.isStreaming && msg.nodeLabel && (
                  <div className={styles.statusPanel}>
                    <div className={styles.spinner} />
                    <span>{msg.nodeLabel}</span>
                  </div>
                )}

                {/* Message text */}
                {msg.text && (
                  <div className={styles.messageText}>
                    <ReactMarkdown>{msg.text}</ReactMarkdown>
                  </div>
                )}

                {/* Confidence score bar */}
                {!msg.isUser && !msg.isStreaming && msg.confidenceScore !== undefined && (
                  <div className={styles.confidenceBar}>
                    <div className={styles.confidenceLabel}>
                      Confidence: {msg.confidenceScore}%
                    </div>
                    <div className={styles.confidenceTrack}>
                      <div
                        className={styles.confidenceFill}
                        style={{
                          width: `${msg.confidenceScore}%`,
                          background:
                            msg.confidenceScore >= 75
                              ? 'linear-gradient(90deg, #00e676, #00b0ff)'
                              : msg.confidenceScore >= 50
                              ? 'linear-gradient(90deg, #ffd740, #ff9100)'
                              : 'linear-gradient(90deg, #ff5252, #ff1744)',
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Suggested follow-up actions */}
                {!msg.isUser && !msg.isStreaming && msg.suggestedActions && msg.suggestedActions.length > 0 && (
                  <div className={styles.suggestedActions}>
                    {msg.suggestedActions.map((action, idx) => (
                      <button
                        key={idx}
                        className={styles.actionChip}
                        onClick={() => handleSuggestedAction(action)}
                      >
                        {action}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <footer className={styles.inputArea}>
          <form className={styles.inputForm} onSubmit={handleFormSubmit}>
            <input
              id="chat-input"
              type="text"
              className={styles.inputField}
              placeholder="Ask your AI to analyze finances, search documents, or set goals..."
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              disabled={isLoading}
            />
            <button
              type="submit"
              id="chat-send-button"
              className={styles.sendButton}
              aria-label="Send"
              disabled={isLoading}
            >
              <svg viewBox="0 0 24 24">
                <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
              </svg>
            </button>
          </form>
        </footer>
      </main>
    </div>
  );
}
