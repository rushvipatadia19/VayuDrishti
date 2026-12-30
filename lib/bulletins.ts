import crypto from 'node:crypto';
import { safeHttpUrl } from '@/lib/safeUrl';

export interface NewsItem {
  id: string;
  title: string;
  description: string;
  url: string;
  publishedAt: string | null;
  source: string;
  category: string;
  locationName: string | null;
  lat: number | null;
  lng: number | null;
  isInferredLocation: boolean;
  origin?: string;
  retrievedAt?: string;
}

export const PIB_FEEDS = [
  // PIB all-India releases. The `reg=48` parameter is required; without it PIB returns an empty channel.
  { url: 'https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=5&reg=48', name: 'Press Information Bureau (PIB)' },
  { url: 'https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=1&reg=48', name: 'Press Information Bureau (PIB)' },
  { url: 'https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=20&reg=48', name: 'Press Information Bureau (PIB)' },
  { url: 'https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=21&reg=48', name: 'Press Information Bureau (PIB)' },
];

export const ENV_TOPICS: Record<string, string[]> = {
  air: ['air quality', 'air pollution', 'aqi', 'pm2.5', 'pm10', 'smog', 'stubble burning', 'caqm', 'grap', 'ncap', 'clean air', 'emission', 'cpcb'],
  water: ['water quality', 'river pollution', 'sewage', 'effluent', 'water conservation', 'yamuna', 'ganga', 'groundwater', 'water body'],
  waste: ['solid waste', 'waste management', 'landfill', 'dumping', 'plastic waste', 'swachh', 'open burning'],
  noise: ['noise pollution', 'noise level', 'industrial noise', 'noise standards'],
};

export const KNOWN_INDIAN_LOCATIONS: { name: string; lat: number; lng: number }[] = [
  { name: 'Delhi', lat: 28.6139, lng: 77.209 },
  { name: 'Mumbai', lat: 19.076, lng: 72.8777 },
  { name: 'Kolkata', lat: 22.5726, lng: 88.3639 },
  { name: 'Chennai', lat: 13.0827, lng: 80.2707 },
  { name: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
  { name: 'Hyderabad', lat: 17.385, lng: 78.4867 },
  { name: 'Ahmedabad', lat: 23.0225, lng: 72.5714 },
  { name: 'Pune', lat: 18.5204, lng: 73.8567 },
  { name: 'Jaipur', lat: 26.9124, lng: 75.7873 },
  { name: 'Lucknow', lat: 26.8467, lng: 80.9462 },
  { name: 'Kanpur', lat: 26.4499, lng: 80.3319 },
  { name: 'Punjab', lat: 31.1471, lng: 75.3412 },
  { name: 'Haryana', lat: 29.0588, lng: 76.0856 },
  { name: 'Maharashtra', lat: 19.7515, lng: 75.7139 },
  { name: 'Gujarat', lat: 22.2587, lng: 71.1924 },
  { name: 'Patna', lat: 25.5941, lng: 85.1376 },
  { name: 'Varanasi', lat: 25.3176, lng: 82.9739 },
];

export function classifyTopic(text: string): string | null {
  const hay = text.toLowerCase();
  for (const [cat, words] of Object.entries(ENV_TOPICS)) {
    if (words.some((w) => hay.includes(w))) return cat;
  }
  return null;
}

export function decodeEntitiesSafe(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d{1,5});/g, (_, n: string) => {
      const code = Number(n);
      return code > 31 && code < 65536 ? String.fromCharCode(code) : ' ';
    });
}

export function stripMarkup(text: string): string {
  return decodeEntitiesSafe(text.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function inferLocation(text: string): { locationName: string | null; lat: number | null; lng: number | null } {
  const lower = text.toLowerCase();
  for (const loc of KNOWN_INDIAN_LOCATIONS) {
    if (new RegExp(`\\b${loc.name.toLowerCase()}\\b`).test(lower)) {
      return { locationName: loc.name, lat: loc.lat, lng: loc.lng };
    }
  }
  return { locationName: null, lat: null, lng: null };
}

function extractTag(xml: string, tag: string): string {
  const cdata = xml.match(new RegExp(`<${tag}[^>]*>\\s*<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>\\s*</${tag}>`, 'i'));
  if (cdata) return cdata[1].trim();
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!match) return '';
  return decodeEntitiesSafe(match[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/**
 * Safe, bounded RSS parser (no external entity expansion, no invented date).
 * Keeps only environment-related releases from allowlisted government feed URLs.
 */
export function parseRss(xmlInput: string, feedUrl: string, sourceName: string): NewsItem[] {
  const xml = xmlInput.replace(/<!DOCTYPE[\s\S]*?>/gi, '').slice(0, 1_500_000);
  if (/<!ENTITY/i.test(xml)) return [];
  const items: NewsItem[] = [];
  const seen = new Set<string>();
  const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const itemXml of itemMatches.slice(0, 80)) {
    const title = stripMarkup(extractTag(itemXml, 'title'));
    const description = stripMarkup(extractTag(itemXml, 'description'));
    const rawLink = extractTag(itemXml, 'link') || extractTag(itemXml, 'guid');
    const pubDateStr = extractTag(itemXml, 'pubDate');
    if (!title || title.length < 8) continue;
    const url = safeHttpUrl(rawLink);
    if (!url || !url.startsWith('https://')) continue;
    let host = '';
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      continue;
    }
    if (!host.endsWith('gov.in') && host !== 'pib.gov.in') continue;
    const category = classifyTopic(`${title} ${description}`);
    if (!category) continue;
    let publishedAt: string | null = null;
    if (pubDateStr) {
      const d = new Date(pubDateStr);
      if (!Number.isNaN(d.getTime()) && d.getTime() <= Date.now() + 86400_000) publishedAt = d.toISOString();
    }
    const id = `pib-${crypto.createHash('sha256').update(url).digest('hex').slice(0, 16)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const loc = inferLocation(`${title} ${description}`);
    items.push({
      id,
      title,
      description: description.slice(0, 320),
      url,
      publishedAt,
      source: sourceName,
      category: category.charAt(0).toUpperCase() + category.slice(1),
      locationName: loc.locationName,
      lat: loc.lat,
      lng: loc.lng,
      isInferredLocation: Boolean(loc.locationName),
      origin: 'rss',
      retrievedAt: new Date().toISOString(),
    });
  }
  return items;
}

/** Validate and extract a genuine PIB press release page (same rules as Kit/verify-bulletin.mjs). */
export function parsePibReleasePage(html: string, sourceUrl: string): { ok: true; item: NewsItem } | { ok: false; error: string } {
  let src: URL;
  try {
    src = new URL(sourceUrl);
  } catch {
    return { ok: false, error: 'Invalid URL.' };
  }
  if (!['pib.gov.in', 'www.pib.gov.in'].includes(src.hostname) || src.protocol !== 'https:' || !/^\/PressReleasePage\.aspx$/i.test(src.pathname) || !/^\d+$/.test(src.searchParams.get('PRID') || '')) {
    return { ok: false, error: 'Expected a PIB HTTPS press release URL with a PRID.' };
  }
  const withoutScripts = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').slice(0, 2_000_000);
  const text = decodeEntitiesSafe(withoutScripts.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const titleCandidates = [...withoutScripts.matchAll(/<(h1|h2)[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => stripMarkup(m[2]));
  const classTitles = [...withoutScripts.matchAll(/class="[^"]*(?:ReleaseHead|releasehead|lblHeading)[^"]*"[^>]*>([\s\S]*?)<\//gi)].map((m) => stripMarkup(m[1]));
  const title = [...classTitles, ...titleCandidates].find(
    (t) => t.length > 8 && t.length < 600 && text.includes(t.slice(0, 60)) && /pollution|air quality|clean air|waste|water|noise|environment|sewage|CPCB|CAQM|river|smog|NCAP/i.test(t)
  );
  if (!title) return { ok: false, error: 'Could not verify the release heading or environment topic on this page.' };
  const m = text.match(/Posted On\s*:\s*(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})\s+(\d{1,2}):(\d\d)\s*(AM|PM)/i);
  if (!m) return { ok: false, error: 'Could not verify the official publication timestamp.' };
  const month = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
  if (month < 1) return { ok: false, error: 'Invalid publication month.' };
  const hour = (Number(m[4]) % 12) + (m[6].toUpperCase() === 'PM' ? 12 : 0);
  const pad = (x: number) => String(x).padStart(2, '0');
  const date = new Date(`${m[3]}-${pad(month)}-${pad(Number(m[1]))}T${pad(hour)}:${m[5]}:00+05:30`);
  if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now() || Number(m[4]) < 1 || Number(m[4]) > 12) {
    return { ok: false, error: 'Publication date is invalid or in the future.' };
  }
  const category = classifyTopic(`${title} ${text.slice(0, 1200)}`) || 'Government release';
  const loc = inferLocation(`${title} ${text.slice(0, 1200)}`);
  return {
    ok: true,
    item: {
      id: `pib-${crypto.createHash('sha256').update(src.href).digest('hex').slice(0, 16)}`,
      title,
      description: text.slice(0, 320),
      url: src.href,
      publishedAt: date.toISOString(),
      source: 'Press Information Bureau',
      category: category.charAt(0).toUpperCase() + category.slice(1),
      locationName: loc.locationName,
      lat: loc.lat,
      lng: loc.lng,
      isInferredLocation: Boolean(loc.locationName),
      origin: 'admin_verified',
    },
  };
}
