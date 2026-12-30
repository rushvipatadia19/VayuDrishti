'use client';

import React, { useEffect, useRef, useState } from 'react';

interface SpeechRecognitionResultItem {
  isFinal: boolean;
  0: { transcript: string };
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: { length: number; [index: number]: SpeechRecognitionResultItem };
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type WindowWithSpeech = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

interface VoiceInputProps {
  onTranscript: (text: string) => void;
}

/**
 * Optional voice dictation for the report description.
 * Requires explicit microphone permission, shows visible recording state, and never submits.
 * Speech recognition may be processed by the browser provider; manual typing always remains available.
 */
export function VoiceInput({ onTranscript }: VoiceInputProps) {
  const [supported, setSupported] = useState(false);
  const [recording, setRecording] = useState(false);
  const [lang, setLang] = useState('en-IN');
  const [status, setStatus] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const finalRef = useRef('');

  useEffect(() => {
    const w = window as WindowWithSpeech;
    setSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => {
      recRef.current?.abort();
    };
  }, []);

  function start() {
    if (!consent) {
      setStatus('Confirm consent to use the microphone and an external speech service.');
      return;
    }
    const w = window as WindowWithSpeech;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setSupported(false);
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      finalRef.current = '';
      rec.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) finalRef.current += `${res[0].transcript} `;
          else interim += res[0].transcript;
        }
        onTranscript(`${finalRef.current}${interim}`.trim());
      };
      rec.onerror = (e) => {
        setStatus(e.error === 'not-allowed' ? 'Microphone permission was denied. Type your description instead.' : `Speech recognition error: ${e.error}`);
        setRecording(false);
      };
      rec.onend = () => setRecording(false);
      recRef.current = rec;
      rec.start();
      setRecording(true);
      setStatus('Recording… Speak now. The transcript stays editable and is never submitted automatically.');
    } catch {
      setStatus('Could not start voice recording. Type your description instead.');
    }
  }

  function stop() {
    recRef.current?.stop();
    setRecording(false);
    setStatus('Recording stopped.');
  }

  function cancel() {
    recRef.current?.abort();
    setRecording(false);
    setStatus('Recording cancelled.');
  }

  if (!supported) {
    return (
      <p className="text-[11px] text-[#6B8076]">
        Voice input is not supported in this browser. Manual text entry is available.
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="flex items-center gap-1.5">
          <span className="text-[#4F665B]">Voice language</span>
          <select
            aria-label="Voice recognition language"
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            disabled={recording}
            className="px-2 py-1 rounded-lg border border-[#D5E1DA] bg-white text-xs"
          >
            <option value="en-IN">English (India)</option>
            <option value="hi-IN">हिन्दी</option>
            <option value="mr-IN">मराठी</option>
          </select>
        </label>
        {!recording ? (
          <button type="button" onClick={start} className="px-3 py-1.5 rounded-full bg-[#103C32] text-white font-semibold">
            Start voice input
          </button>
        ) : (
          <>
            <button type="button" onClick={stop} className="px-3 py-1.5 rounded-full bg-[#FFB67D] text-[#103C32] font-semibold">
              Stop
            </button>
            <button type="button" onClick={cancel} className="px-3 py-1.5 rounded-full border border-[#D5E1DA] text-[#103C32] font-semibold">
              Cancel
            </button>
          </>
        )}
      </div>
      <label className="flex items-start gap-1.5 text-[11px] text-[#5B7066]">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} disabled={recording} className="mt-0.5 accent-[#103C32]" />
        <span>I consent to microphone use. My browser may send audio to its speech recognition service to produce text.</span>
      </label>
      {status && <p role="status" className="text-[11px] text-[#4A5F55]">{status}</p>}
    </div>
  );
}
