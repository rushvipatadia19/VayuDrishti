'use client';

import React, { useRef, useState } from 'react';
import { uploadEvidenceFile, UploadError, maybeCompressImage } from '@/lib/uploadClient';
import type { CaseEvidence } from '@/lib/types';

interface EvidenceUploaderProps {
  incidentId: string;
  purpose?: 'report' | 'resolution' | 'inspection';
  label?: string;
  onUploaded?: (evidence: CaseEvidence) => void;
  disabled?: boolean;
  accept?: string;
}

/**
 * Uploads a private photo to an existing case with visible stage/progress and retry.
 * Uses multipart for small files and signed quarantine upload for large files.
 */
export function EvidenceUploader({
  incidentId,
  purpose = 'report',
  label = 'Add photo evidence',
  onUploaded,
  disabled = false,
  accept = 'image/jpeg,image/png,image/webp',
}: EvidenceUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);

  async function handleFile(file: File) {
    setBusy(true);
    setError(null);
    setLastFile(file);
    try {
      const ev = await uploadEvidenceFile(file, incidentId, purpose, (p) => {
        setStage(p.stage);
        setPercent(p.percent);
      });
      setStage('done');
      onUploaded?.(ev);
      if (inputRef.current) inputRef.current.value = '';
    } catch (err) {
      const ue = err instanceof UploadError ? err : null;
      setError(`${(err as Error).message}${ue?.stage ? ` (failed at ${ue.stage})` : ''}`);
      setStage('error');
    } finally {
      setBusy(false);
    }
  }

  async function handlePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) await handleFile(await maybeCompressImage(file));
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={handlePick}
          disabled={disabled || busy}
          className="sr-only"
          id={`ev-upload-${purpose}-${incidentId}`}
        />
        <label
          htmlFor={`ev-upload-${purpose}-${incidentId}`}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
            disabled || busy ? 'bg-[#E9EFEA] text-[#7A8F86] cursor-not-allowed' : 'bg-[#103C32] text-white hover:bg-[#0c2f27]'
          }`}
          aria-disabled={disabled || busy}
        >
          {busy ? `Uploading… ${percent}%` : label}
        </label>
        {busy && (
          <div className="flex-1 min-w-[100px] h-1.5 rounded-full bg-[#E3EBE5] overflow-hidden" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-[#087C68] transition-all" style={{ width: `${percent}%` }} />
          </div>
        )}
        {stage && busy && <span className="text-[11px] text-[#5B7066]">{stage}</span>}
      </div>
      {error && (
        <div role="alert" className="text-xs text-rose-700 flex flex-wrap items-center gap-2">
          <span>{error}</span>
          {lastFile && !busy && (
            <button type="button" onClick={() => handleFile(lastFile)} className="font-semibold underline">
              Retry
            </button>
          )}
        </div>
      )}
    </div>
  );
}
