import { api } from '@/lib/api';
import { getBrowserSupabase } from '@/lib/supabase/browser';
import type { CaseEvidence } from '@/lib/types';

export const DIRECT_UPLOAD_LIMIT = 4 * 1024 * 1024;
export const ALLOWED_EVIDENCE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export type UploadStage = 'preparing' | 'uploading' | 'finalizing' | 'done' | 'error';

export interface UploadProgress {
  stage: UploadStage;
  percent: number;
  message?: string;
}

export class UploadError extends Error {
  stage: string;
  code?: string;
  constructor(message: string, stage: string, code?: string) {
    super(message);
    this.name = 'UploadError';
    this.stage = stage;
    this.code = code;
  }
}

/**
 * Compress/re-encode large phone photos in the browser where supported.
 * Falls back to the original file if canvas conversion is not available.
 */
export async function maybeCompressImage(file: File, maxDimension = 2400, quality = 0.86): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/webp') return file;
  if (typeof document === 'undefined' || typeof URL === 'undefined') return file;
  if (file.size < 1.2 * 1024 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    if (scale >= 1 && file.size < 3 * 1024 * 1024) return file;
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.(png|webp|jpe?g)$/i, '.jpg'), { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export async function uploadEvidenceFile(
  file: File,
  incidentId: string,
  purpose: 'report' | 'resolution' | 'inspection' = 'report',
  onProgress?: (p: UploadProgress) => void
): Promise<CaseEvidence> {
  const prepared = await maybeCompressImage(file);
  onProgress?.({ stage: 'preparing', percent: 5 });

  if (prepared.size <= DIRECT_UPLOAD_LIMIT) {
    const fd = new FormData();
    fd.append('file', prepared);
    fd.append('incidentId', incidentId);
    fd.append('purpose', purpose);
    onProgress?.({ stage: 'uploading', percent: 30 });
    try {
      const res = await api<CaseEvidence>('/api/evidence', { method: 'POST', body: fd });
      onProgress?.({ stage: 'done', percent: 100 });
      return res;
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 413) {
        throw new UploadError('The file is too large for a direct upload. Try a smaller photo.', 'uploading', 'PAYLOAD_TOO_LARGE');
      }
      throw new UploadError((err as Error).message || 'Upload failed.', 'uploading', (err as { code?: string }).code);
    }
  }

  // Large file: owner-scoped signed direct upload through quarantine, then server finalize.
  let intent: { uploadId: string; bucket: string; path: string; token: string };
  try {
    intent = await api('/api/evidence/intent', {
      method: 'POST',
      body: JSON.stringify({
        incidentId,
        purpose,
        fileName: prepared.name,
        mediaType: prepared.type,
        sizeBytes: prepared.size,
      }),
    });
  } catch (err) {
    throw new UploadError((err as Error).message || 'Could not start upload.', 'preparing', (err as { code?: string }).code);
  }

  onProgress?.({ stage: 'uploading', percent: 35 });
  const supabase = getBrowserSupabase();
  if (!supabase) {
    throw new UploadError('Browser upload client is not configured.', 'uploading', 'UNAVAILABLE');
  }
  const { error: upErr } = await supabase.storage
    .from(intent.bucket)
    .uploadToSignedUrl(intent.path, intent.token, prepared, { contentType: prepared.type });
  if (upErr) {
    throw new UploadError('Direct upload failed. Check your connection and retry.', 'uploading', 'STORAGE_ERROR');
  }

  onProgress?.({ stage: 'finalizing', percent: 75 });
  try {
    const res = await api<CaseEvidence>('/api/evidence/finalize', {
      method: 'POST',
      body: JSON.stringify({ uploadId: intent.uploadId, originalName: prepared.name, mediaType: prepared.type }),
    });
    onProgress?.({ stage: 'done', percent: 100 });
    return res;
  } catch (err) {
    throw new UploadError((err as Error).message || 'Finalizing the upload failed.', 'finalizing', (err as { code?: string }).code);
  }
}
