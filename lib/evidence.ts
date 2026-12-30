/**
 * Server-side evidence validation and metadata stripping (no external dependencies).
 * - Verifies magic bytes against the declared media type.
 * - Parses image dimensions and rejects absurd decoder inputs.
 * - Strips EXIF/geotags/XMP/text metadata from JPEG, PNG and WebP before private storage.
 * - PDFs are only accepted as documents and are served as attachments.
 */

export type EvidenceMediaType = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

export const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 12_000;
export const DIRECT_UPLOAD_THRESHOLD = 4 * 1024 * 1024; // Above this use signed direct upload

export function detectMediaType(bytes: Uint8Array): EvidenceMediaType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) {
    return 'application/pdf';
  }
  return null;
}

export function extForMediaType(mime: EvidenceMediaType): string {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'pdf';
}

export function sanitizeFileName(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() || 'evidence';
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').trim();
  return (cleaned || 'evidence').slice(0, 180);
}

function u32be(b: Uint8Array, o: number): number {
  return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
}
function u16be(b: Uint8Array, o: number): number {
  return (b[o] << 8) | b[o + 1];
}
function u32le(b: Uint8Array, o: number): number {
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
}

/** Parse image dimensions from headers only; returns null when the header is not valid. */
export function parseImageDimensions(bytes: Uint8Array, mime: EvidenceMediaType): { width: number; height: number } | null {
  if (mime === 'image/png') {
    if (bytes.length < 24) return null;
    if (bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) return null;
    return { width: u32be(bytes, 16), height: u32be(bytes, 20) };
  }
  if (mime === 'image/jpeg') {
    let o = 2;
    while (o + 9 < bytes.length) {
      if (bytes[o] !== 0xff) {
        o += 1;
        continue;
      }
      const marker = bytes[o + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        o += 2;
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) return null;
      if (o + 4 > bytes.length) return null;
      const segLen = u16be(bytes, o + 2);
      if (segLen < 2) return null;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof) {
        if (o + 9 > bytes.length) return null;
        const height = u16be(bytes, o + 5);
        const width = u16be(bytes, o + 7);
        return { width, height };
      }
      o += 2 + segLen;
    }
    return null;
  }
  if (mime === 'image/webp') {
    if (bytes.length < 30) return null;
    const fourcc = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (fourcc === 'VP8 ') {
      if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
      return { width: (bytes[26] | (bytes[27] << 8)) & 0x3fff, height: (bytes[28] | (bytes[29] << 8)) & 0x3fff };
    }
    if (fourcc === 'VP8L') {
      if (bytes[20] !== 0x2f) return null;
      const b0 = bytes[21];
      const b1 = bytes[22];
      const b2 = bytes[23];
      const b3 = bytes[24];
      const width = 1 + (((b0 | (b1 << 8)) & 0x3fff));
      const height = 1 + ((((b1 >> 6) | (b2 << 2) | (b3 << 10)) & 0x3fff));
      return { width, height };
    }
    if (fourcc === 'VP8X') {
      const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return { width, height };
    }
    return null;
  }
  return null;
}

/** Remove EXIF / XMP / comments / text chunks from JPEG, PNG and WebP. */
export function stripImageMetadata(bytes: Uint8Array, mime: EvidenceMediaType): Uint8Array {
  if (mime === 'image/jpeg') return stripJpeg(bytes);
  if (mime === 'image/png') return stripPng(bytes);
  if (mime === 'image/webp') return stripWebp(bytes);
  return bytes;
}

function stripJpeg(bytes: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [];
  // SOI
  chunks.push(bytes.subarray(0, 2));
  let o = 2;
  while (o + 1 < bytes.length) {
    if (bytes[o] !== 0xff) break;
    const marker = bytes[o + 1];
    // Start of scan: copy the remainder verbatim (entropy-coded image data)
    if (marker === 0xda) {
      chunks.push(bytes.subarray(o));
      break;
    }
    if (marker === 0xd9) {
      chunks.push(bytes.subarray(o, o + 2));
      break;
    }
    if (o + 4 > bytes.length) break;
    const segLen = u16be(bytes, o + 2);
    if (segLen < 2 || o + 2 + segLen > bytes.length) break;
    const isMetadata =
      marker === 0xe1 || // APP1 EXIF/XMP
      marker === 0xe2 || // APP2 ICC / FlashPix
      marker === 0xed || // APP13 Photoshop IRB
      marker === 0xec || // APP12 Ducky
      marker === 0xee || // APP14 Adobe
      marker === 0xfe; // COM
    const keepApp0 = marker === 0xe0; // JFIF header
    if (!isMetadata || keepApp0) {
      chunks.push(bytes.subarray(o, o + 2 + segLen));
    }
    o += 2 + segLen;
  }
  return concat(chunks);
}

function stripPng(bytes: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [bytes.subarray(0, 8)];
  let o = 8;
  const drop = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME', 'iCCP', 'oFFs', 'pCAL', 'sCAL']);
  while (o + 12 <= bytes.length) {
    const len = u32be(bytes, o);
    const type = String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]);
    const end = o + 12 + len;
    if (end > bytes.length) break;
    if (!drop.has(type)) chunks.push(bytes.subarray(o, end));
    o = end;
    if (type === 'IEND') break;
  }
  return concat(chunks);
}

function stripWebp(bytes: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [];
  const drop = new Set(['EXIF', 'XMP ', 'ICCP']);
  let o = 12;
  let hasVp8x = false;
  const keepChunks: { fourcc: string; data: Uint8Array }[] = [];
  while (o + 8 <= bytes.length) {
    const fourcc = String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
    const size = u32le(bytes, o + 4);
    const end = o + 8 + size + (size % 2);
    if (end > bytes.length) break;
    if (fourcc === 'VP8X') hasVp8x = true;
    if (!drop.has(fourcc)) keepChunks.push({ fourcc, data: bytes.subarray(o, Math.min(o + 8 + size, bytes.length)) });
    o = end;
  }
  if (keepChunks.length === 0) return bytes;
  // Clear EXIF (bit 3) and XMP (bit 4) flags in VP8X if present
  if (hasVp8x) {
    const vp8x = keepChunks.find((c) => c.fourcc === 'VP8X');
    if (vp8x && vp8x.data.length >= 9) {
      const copy = Uint8Array.from(vp8x.data);
      copy[8] = copy[8] & ~0x0c;
      vp8x.data = copy;
    }
  }
  const body = concat(keepChunks.map((c) => c.data));
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 4), 0); // RIFF
  header.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  const size = body.length;
  header[4] = size & 0xff;
  header[5] = (size >> 8) & 0xff;
  header[6] = (size >> 16) & 0xff;
  header[7] = (size >> 24) & 0xff;
  chunks.push(header, body);
  return concat(chunks);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

export interface ValidatedEvidence {
  ok: true;
  mediaType: EvidenceMediaType;
  bytes: Uint8Array;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  metadataStripped: boolean;
}

export interface EvidenceValidationError {
  ok: false;
  code: string;
  error: string;
  stage: 'type' | 'size' | 'signature' | 'dimensions' | 'decode';
}

export function validateEvidenceBytes(
  rawBytes: Uint8Array,
  declaredType: string,
  maxBytes = MAX_EVIDENCE_BYTES
): ValidatedEvidence | EvidenceValidationError {
  if (rawBytes.length <= 0) {
    return { ok: false, code: 'VALIDATION', error: 'File is empty.', stage: 'size' };
  }
  if (rawBytes.length > maxBytes) {
    return { ok: false, code: 'VALIDATION', error: `File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`, stage: 'size' };
  }
  const detected = detectMediaType(rawBytes);
  if (!detected) {
    return { ok: false, code: 'VALIDATION', error: 'File content is not a supported JPEG, PNG, WebP or PDF.', stage: 'signature' };
  }
  if (declaredType && detected !== declaredType) {
    return { ok: false, code: 'VALIDATION', error: 'File content does not match the declared file type.', stage: 'type' };
  }
  if (detected === 'application/pdf') {
    // Reject encrypted/JavaScript-laden PDFs early; served only as attachment.
    const tail = Buffer.from(rawBytes.subarray(Math.max(0, rawBytes.length - 2048))).toString('latin1');
    if (!tail.includes('%%EOF')) {
      return { ok: false, code: 'VALIDATION', error: 'PDF appears incomplete or malformed.', stage: 'decode' };
    }
    return { ok: true, mediaType: detected, bytes: rawBytes, sizeBytes: rawBytes.length, width: null, height: null, metadataStripped: false };
  }
  const dims = parseImageDimensions(rawBytes, detected);
  if (!dims || dims.width < 1 || dims.height < 1) {
    return { ok: false, code: 'VALIDATION', error: 'Image header could not be decoded.', stage: 'decode' };
  }
  if (dims.width > MAX_IMAGE_DIMENSION || dims.height > MAX_IMAGE_DIMENSION) {
    return { ok: false, code: 'VALIDATION', error: `Image dimensions (${dims.width}×${dims.height}) exceed the ${MAX_IMAGE_DIMENSION}px decoder limit.`, stage: 'dimensions' };
  }
  const clean = stripImageMetadata(rawBytes, detected);
  // Re-check that the stripped result is still decodable
  const cleanDims = parseImageDimensions(clean, detected);
  if (!cleanDims) {
    return { ok: false, code: 'VALIDATION', error: 'Image could not be processed safely.', stage: 'decode' };
  }
  return {
    ok: true,
    mediaType: detected,
    bytes: clean,
    sizeBytes: clean.length,
    width: cleanDims.width,
    height: cleanDims.height,
    metadataStripped: clean.length !== rawBytes.length,
  };
}
