'use client';

import React, { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface PhotoUploadProps {
  onFileSelected: (file: File | null) => void;
  disabled?: boolean;
  /** When true, the file is kept locally until the user signs in and claims a guest report. */
  localOnly?: boolean;
  localOnlyMessage?: string;
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const MAX_BYTES = 10 * 1024 * 1024;

export function PhotoUpload({ onFileSelected, disabled = false, localOnly = false, localOnlyMessage }: PhotoUploadProps) {
  const [preview, setPreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [fileSizeLabel, setFileSizeLabel] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [isHeic, setIsHeic] = useState(false);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.has(file.type)) {
      setError('Please choose a JPEG, PNG, or WebP photo.');
      return;
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      setError('File size must be under 10 MB.');
      return;
    }
    const heic = file.type === 'image/heic' || file.type === 'image/heif';
    setError(null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(file));
    setFileName(file.name);
    setFileSizeLabel(`${(file.size / 1024).toFixed(0)} KB`);
    setIsHeic(heic);
    onFileSelected(file);
    e.target.value = '';
  }

  function handleClear() {
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setFileName('');
    setFileSizeLabel('');
    setIsHeic(false);
    setError(null);
    onFileSelected(null);
  }

  return (
    <div className="space-y-2">
      {!preview ? (
        <label className="flex flex-col items-center justify-center w-full h-28 px-4 transition bg-[#F7FAF8] border-2 border-[#C8DDD0] border-dashed rounded-xl cursor-pointer hover:bg-[#EEF6F1] hover:border-[#103C32]">
          <div className="flex flex-col items-center justify-center text-center">
            <svg className="w-7 h-7 mb-1.5 text-[#3B5B4E]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <p className="text-xs text-[#103C32] font-medium">
              Attach photo evidence <span className="text-[#5B7066] font-normal">(optional · JPG, PNG, WebP · max 10 MB)</span>
            </p>
            <p className="text-[11px] text-[#6B8076] mt-0.5">
              {localOnly
                ? localOnlyMessage || 'Kept on this device until it can be uploaded after sign-in.'
                : 'Stored privately once submitted. Location and camera metadata are removed on upload.'}
            </p>
          </div>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleFileChange}
            disabled={disabled}
            aria-label="Choose a photo"
          />
        </label>
      ) : (
        <Card className="rounded-xl border-[#C8DDD0] bg-[#F7FAF8] p-2.5 flex items-center gap-3">
          <img src={preview} alt="Selected evidence preview" className="w-14 h-14 object-cover rounded-lg border border-[#C8DDD0]" />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-[#103C32] truncate">{fileName}</div>
            <div className="text-[11px] text-[#5B7066]">
              {fileSizeLabel} · {localOnly ? 'Pending upload (saved on this device)' : 'Ready to upload privately'}
            </div>
            {isHeic && <div className="text-[11px] text-amber-800 mt-0.5">HEIC photos may be converted by your browser before upload.</div>}
          </div>
          <Button type="button" variant="ghost" onClick={handleClear} disabled={disabled} className="text-xs text-rose-700 hover:text-rose-900 hover:bg-rose-50">
            Remove
          </Button>
        </Card>
      )}

      {error && (
        <p role="alert" className="text-xs text-rose-700 font-medium">
          {error}
        </p>
      )}
    </div>
  );
}
