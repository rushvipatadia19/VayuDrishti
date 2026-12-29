'use client';

import React, { useEffect, useRef, useState } from 'react';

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

interface Message {
  role: 'user' | 'assistant';
  content: string;
  offline?: boolean;
}

export function VayuAssistant({
  caseContext,
  externalOpen,
  externalPrefill,
  externalRequestId,
  onExternalHandled,
}: VayuAssistantProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content:
        'Namaste! I am Vayu Assistant (वायुदृष्टि सहायक). You can ask me about CPCB air quality standards, PM2.5/PM10 health impacts, anomaly evaluation, or the incident response lifecycle.',
    },
  ]);
  const inputRef = useRef<HTMLInputElement>(null);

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

  async function handleSend(textToSend?: string) {
    const text = textToSend ?? input;
    if (!text.trim() || loading) return;

    const newMessages: Message[] = [...messages, { role: 'user', content: text.trim() }];
    setMessages(newMessages);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages.slice(-5).map((m) => ({
            role: m.role,
            content: m.content.slice(0, 2000),
          })),
          caseContext,
        }),
      });

      const json = await res.json();
      if (res.ok && json.success && json.data?.message) {
        setMessages([
          ...newMessages,
          {
            role: 'assistant',
            content: json.data.message,
            offline: Boolean(json.data.fallback),
          },
        ]);
      } else {
        setMessages([
          ...newMessages,
          {
            role: 'assistant',
            content: json?.error || 'Unable to reach assistant engine at this time. Please retry in a moment.',
            offline: true,
          },
        ]);
      }
    } catch {
      setMessages([
        ...newMessages,
        {
          role: 'assistant',
          content: 'Network connection issue. Please check your connectivity and try again.',
          offline: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  const suggestedPrompts = caseContext?.incidentId
    ? [
        'Why was this incident flagged?',
        'What does the CPCB standard mean here?',
        'What corrective action is recommended?',
      ]
    : [
        'Explain what PM2.5 means.',
        'What are CPCB 24-hour limits for PM10?',
        'How does the incident workflow work?',
      ];

  return (
    <>
      {/* Floating Trigger Button */}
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

      {/* Floating Chat Modal */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Vayu Assistant"
          className="fixed bottom-16 right-4 sm:right-5 z-[950] w-[calc(100vw-2rem)] max-w-[400px] h-[min(500px,72vh)] bg-white rounded-2xl shadow-2xl border border-[#DCE7DF] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="bg-[#103C32] text-white p-3.5 flex justify-between items-center border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center font-bold text-xs text-[#B0EFD1]">
                व
              </div>
              <div>
                <div className="font-semibold text-xs leading-none">Vayu Assistant · वायुदृष्टि</div>
                <div className="text-[10px] text-[#B0EFD1] mt-0.5">
                  AI-assisted screening &amp; standards guidance
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close Vayu Assistant"
              className="text-[#C6E2D6] hover:text-white text-lg leading-none px-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B0EFD1]"
            >
              &times;
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#F8FAF8]">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] p-3 rounded-xl text-xs leading-relaxed whitespace-pre-line ${
                    m.role === 'user'
                      ? 'bg-[#103C32] text-white rounded-br-sm'
                      : 'bg-white text-[#103C32] border border-[#E3EBE5] rounded-bl-sm shadow-xs'
                  }`}
                >
                  <div>{m.content}</div>
                  {m.offline && (
                    <div className="mt-1.5 text-[10px] text-amber-700 font-medium">
                      offline answer
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-white border border-[#E3EBE5] text-[#5B7066] p-2.5 rounded-xl text-xs italic flex items-center gap-1.5 shadow-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#087C68] animate-ping" />
                  Formulating guidance…
                </div>
              </div>
            )}
          </div>

          {/* Quick Prompts */}
          <div className="px-3 py-2 bg-[#F3F7F4] border-t border-[#E3EBE5] flex flex-wrap gap-1.5">
            {suggestedPrompts.map((prompt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSend(prompt)}
                className="text-[10px] bg-white border border-[#D5E1DA] hover:border-[#087C68] hover:text-[#103C32] text-[#4F665B] px-2.5 py-1 rounded-full transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input Footer */}
          <div className="p-2.5 bg-white border-t border-[#E3EBE5] flex gap-2">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder="Ask about air standards, PM2.5, or your reports…"
              aria-label="Ask Vayu Assistant"
              className="flex-1 px-3 py-2 text-xs text-[#103C32] border border-[#D5E1DA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103C32]"
            />
            <button
              type="button"
              disabled={loading || !input.trim()}
              onClick={() => handleSend()}
              className="px-3 py-2 bg-[#103C32] hover:bg-[#0c2f27] disabled:opacity-50 text-white rounded-lg text-xs font-semibold"
            >
              Send
            </button>
          </div>
        </div>
      )}
    </>
  );
}
