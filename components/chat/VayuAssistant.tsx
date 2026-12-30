'use client';

import React, { useEffect, useRef, useState } from 'react';
import { getAuthHeaders } from '@/lib/api';

export interface AssistantCaseContext {
  incidentId?: string;
  title?: string;
  pollutant?: string;
  reportedValue?: number | null;
  stationName?: string;
  status?: string;
  isAnomaly?: boolean;
  standardLimit?: number;
  exceeded?: boolean;
  explanation?: string;
}

interface VayuAssistantProps {
  caseContext?: AssistantCaseContext;
  externalOpen?: boolean;
  externalPrefill?: string;
  externalRequestId?: number;
  onExternalHandled?: () => void;
}

interface SourceRef {
  id: string;
  title: string;
  url?: string;
  type?: string;
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
  offline?: boolean;
  sources?: SourceRef[];
  incomplete?: boolean;
}

type Language = 'en' | 'hi' | 'mr' | 'hinglish';

export function VayuAssistant({
  caseContext,
  externalOpen,
  externalPrefill,
  externalRequestId,
  onExternalHandled,
}: VayuAssistantProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [language, setLanguage] = useState<Language>('en');
  const [threadId, setThreadId] = useState<string | null>(null);
  const [followUps, setFollowUps] = useState<string[]>([]);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content:
        'Namaste! I am Vayu Assistant (वायुदृष्टि सहायक). I answer from your accessible case records, approved standards and verified bulletins. I cannot change records.',
    },
  ]);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (!externalRequestId) return;
    if (externalOpen) setIsOpen(true);
    if (typeof externalPrefill === 'string' && externalPrefill.trim()) {
      setInput(externalPrefill);
    }
    setTimeout(() => inputRef.current?.focus(), 80);
    onExternalHandled?.();
  }, [externalRequestId, externalOpen, externalPrefill, onExternalHandled]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function handleSend(textToSend?: string) {
    const text = (textToSend ?? input).trim();
    if (!text || loading) return;
    lastUserRef.current = text;

    const historyForApi = [...messages.filter((m) => !m.offline), { role: 'user' as const, content: text }]
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setInput('');
    setLoading(true);
    setFollowUps([]);

    const controller = new AbortController();
    abortRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 45_000);

    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          messages: historyForApi,
          message: text,
          threadId,
          language,
          caseContext: caseContext?.incidentId ? { incidentId: caseContext.incidentId } : undefined,
        }),
        signal: controller.signal,
      });

      let json: {
        success?: boolean;
        error?: string;
        code?: string;
        data?: { message?: string; fallback?: boolean; incomplete?: boolean; threadId?: string | null; sources?: SourceRef[]; followUps?: string[] };
      } = {};
      try {
        json = await res.json();
      } catch {
        json = {};
      }

      if (res.status === 401) {
        setMessages((prev) => [...prev, { role: 'assistant', content: 'Your session expired. Please sign in again, then retry.', offline: true }]);
        return;
      }
      if (res.status === 429) {
        setMessages((prev) => [...prev, { role: 'assistant', content: json.error || 'Too many requests. Please wait a minute and try again.', offline: true }]);
        return;
      }
      if (res.ok && json.success && json.data?.message) {
        if (json.data.threadId) setThreadId(json.data.threadId);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: json.data?.message || '',
            offline: Boolean(json.data?.fallback),
            sources: json.data?.sources || [],
            incomplete: Boolean(json.data?.incomplete),
          },
        ]);
        setFollowUps(json.data?.followUps || []);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: json?.error || `Assistant request failed (${res.status}).`, offline: true },
        ]);
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setMessages((prev) => [...prev, { role: 'assistant', content: 'Request stopped.', offline: true }]);
      } else {
        setMessages((prev) => [...prev, { role: 'assistant', content: 'Network connection issue. Check your connection and retry.', offline: true }]);
      }
    } finally {
      clearTimeout(timer);
      abortRef.current = null;
      setLoading(false);
    }
  }

  function handleStop() {
    abortRef.current?.abort();
  }

  function handleNewChat() {
    abortRef.current?.abort();
    setThreadId(null);
    setFollowUps([]);
    setMessages([
      {
        role: 'assistant',
        content: 'Started a new conversation. Ask about your cases, standards, timelines or verified bulletins.',
      },
    ]);
  }

  const suggestedPrompts = caseContext?.incidentId
    ? ['Why was this incident flagged?', 'What is the next valid step for this case?', 'What does the applicable standard mean here?']
    : ['My latest report status', 'What are the CPCB 24-hour limits?', 'Show latest verified bulletins'];

  return (
    <>
      <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-[900]">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          aria-expanded={isOpen}
          aria-label="Open Vayu Assistant"
          className="flex items-center gap-2 px-4 py-2.5 bg-[#103C32] hover:bg-[#0c2f27] text-white rounded-full shadow-lg border border-white/15 text-xs sm:text-sm font-medium transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B0EFD1]"
        >
          <span className="w-2 h-2 rounded-full bg-[#B0EFD1]" aria-hidden="true" />
          <span>Vayu Assistant</span>
        </button>
      </div>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Vayu Assistant"
          className={`fixed bottom-16 right-4 sm:right-5 z-[950] w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-2xl border border-[#DCE7DF] flex flex-col overflow-hidden ${
            expanded ? 'max-w-[680px] h-[min(760px,86vh)]' : 'max-w-[420px] h-[min(560px,78vh)]'
          }`}
        >
          <div className="bg-[#103C32] text-white p-3.5 flex justify-between items-center border-b border-white/10 gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center font-bold text-xs text-[#B0EFD1] shrink-0">व</div>
              <div className="min-w-0">
                <div className="font-semibold text-xs leading-none truncate">Vayu Assistant · वायुदृष्टि</div>
                <div className="text-[10px] text-[#B0EFD1] mt-0.5">Verified records, standards &amp; bulletins</div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <select
                aria-label="Response language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as Language)}
                className="bg-white/10 text-white text-[11px] rounded px-1.5 py-1 border border-white/20"
              >
                <option value="en" className="text-black">EN</option>
                <option value="hi" className="text-black">हिं</option>
                <option value="mr" className="text-black">मर</option>
                <option value="hinglish" className="text-black">Hing</option>
              </select>
              <button type="button" onClick={() => setExpanded((v) => !v)} aria-label={expanded ? 'Shrink chat panel' : 'Expand chat panel'} className="text-[#C6E2D6] hover:text-white text-xs px-1.5 py-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B0EFD1]">
                {expanded ? '⤡' : '⤢'}
              </button>
              <button type="button" onClick={handleNewChat} aria-label="New chat" className="text-[#C6E2D6] hover:text-white text-[11px] px-1.5 py-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B0EFD1]">
                New
              </button>
              <button type="button" onClick={() => setIsOpen(false)} aria-label="Close Vayu Assistant" className="text-[#C6E2D6] hover:text-white text-lg leading-none px-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B0EFD1]">
                &times;
              </button>
            </div>
          </div>

          <div ref={listRef} className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#F8FAF8]" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] p-3 rounded-xl text-xs leading-relaxed whitespace-pre-line ${
                    m.role === 'user'
                      ? 'bg-[#103C32] text-white rounded-br-sm'
                      : 'bg-white text-[#103C32] border border-[#E3EBE5] rounded-bl-sm shadow-xs'
                  }`}
                >
                  <div>{m.content}</div>
                  {m.sources && m.sources.length > 0 && (
                    <div className="mt-2 pt-1.5 border-t border-[#EEF3EF] text-[11px] text-[#4A5F55] space-y-0.5">
                      <div className="font-semibold text-[#103C32]">Sources</div>
                      {m.sources.slice(0, 5).map((s) => (
                        <div key={`${s.type}-${s.id}`}>
                          {s.url ? (
                            <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-[#087C68] underline">
                              {s.title}
                            </a>
                          ) : (
                            <span>{s.title}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {m.offline && m.role === 'assistant' && (
                    <div className="mt-1.5 text-[10px] text-amber-700 font-medium">Retrieved facts only — AI generation unavailable</div>
                  )}
                  {m.incomplete && (
                    <button type="button" onClick={() => handleSend('Continue from where you stopped, keeping the same facts.')} className="mt-1 text-[10px] font-semibold underline text-[#087C68]">
                      Continue answer
                    </button>
                  )}
                  {m.role === 'assistant' && i === messages.length - 1 && !loading && !m.offline && lastUserRef.current && (
                    <button type="button" onClick={() => handleSend(lastUserRef.current || '')} className="mt-1 block text-[10px] font-semibold underline text-[#087C68]">
                      Regenerate
                    </button>
                  )}
                  {m.offline && m.role === 'assistant' && i === messages.length - 1 && lastUserRef.current && (
                    <button type="button" onClick={() => handleSend(lastUserRef.current || '')} className="mt-1 block text-[10px] font-semibold underline text-[#087C68]">
                      Retry
                    </button>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-white border border-[#E3EBE5] text-[#5B7066] p-2.5 rounded-xl text-xs italic flex items-center gap-1.5 shadow-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#087C68] animate-ping" />
                  Retrieving records and preparing guidance…
                </div>
              </div>
            )}
          </div>

          <div className="px-3 py-2 bg-[#F3F7F4] border-t border-[#E3EBE5] flex flex-wrap gap-1.5">
            {(followUps.length > 0 ? followUps : suggestedPrompts).map((prompt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSend(prompt)}
                disabled={loading}
                className="text-[10px] bg-white border border-[#D5E1DA] hover:border-[#087C68] hover:text-[#103C32] text-[#4F665B] px-2.5 py-1 rounded-full transition-colors disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          <div className="p-2.5 bg-white border-t border-[#E3EBE5] flex gap-2">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
              placeholder={language === 'hi' ? 'मानक, PM2.5 या अपनी रिपोर्ट पूछें…' : language === 'mr' ? 'मानके, PM2.5 किंवा तुमच्या तक्रारी विचारा…' : 'Ask about standards, PM2.5, or your reports…'}
              aria-label="Ask Vayu Assistant"
              className="flex-1 px-3 py-2 text-xs text-[#103C32] border border-[#D5E1DA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103C32]"
            />
            {loading ? (
              <button type="button" onClick={handleStop} className="px-3 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-xs font-semibold">
                Stop
              </button>
            ) : (
              <button type="button" disabled={!input.trim()} onClick={() => handleSend()} className="px-3 py-2 bg-[#103C32] hover:bg-[#0c2f27] disabled:opacity-50 text-white rounded-lg text-xs font-semibold">
                Send
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
