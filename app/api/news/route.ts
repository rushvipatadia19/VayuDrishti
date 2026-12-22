import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { ok } from '@/lib/response';
import { safeHttpUrl } from '@/lib/safeUrl';
import { logger } from '@/lib/logger';

export interface NewsItem {
  id: string;
  title: string;
  description: string;
  url: string;
  publishedAt: string;
  source: string;
  category: string;
  locationName: string | null;
  lat: number | null;
  lng: number | null;
  isInferredLocation: boolean;
}

const KNOWN_INDIAN_LOCATIONS: { name: string; lat: number; lng: number }[] = [
  { name: 'Delhi', lat: 28.6139, lng: 77.209 },
  { name: 'NCR', lat: 28.6139, lng: 77.209 },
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
  { name: 'Uttar Pradesh', lat: 26.8467, lng: 80.9462 },
  { name: 'Maharashtra', lat: 19.7515, lng: 75.7139 },
  { name: 'Gujarat', lat: 22.2587, lng: 71.1924 },
  { name: 'Indore', lat: 22.7196, lng: 75.8577 },
  { name: 'Bhopal', lat: 23.2599, lng: 77.4126 },
  { name: 'Patna', lat: 25.5941, lng: 85.1376 },
  { name: 'Varanasi', lat: 25.3176, lng: 82.9739 },
  { name: 'Agra', lat: 27.1767, lng: 78.0081 },
];

// Air-quality-specific keywords only (avoids unrelated releases matching "green"/"climate")
const AIR_ENV_KEYWORDS = [
  'air quality',
  'air pollution',
  'aqi',
  'pm2.5',
  'pm10',
  'cpcb',
  'smog',
  'stubble burning',
  'caqm',
  'grap',
  'ncap',
  'clean air',
  'emission standard',
  'industrial emission',
];

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function extractTag(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  if (!match) return '';
  let content = match[1].trim();
  const cdata = content.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i);
  if (cdata) {
    content = cdata[1].trim();
  }
  return decodeEntities(content.replace(/<[^>]+>/g, '').trim());
}

function parseRssFeed(xml: string): NewsItem[] {
  const items: NewsItem[] = [];
  const seenIds = new Set<string>();
  const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];

  for (const itemXml of itemMatches) {
    const title = extractTag(itemXml, 'title');
    const description = extractTag(itemXml, 'description');
    const rawLink = extractTag(itemXml, 'link');
    const pubDateStr = extractTag(itemXml, 'pubDate');

    if (!title) continue;
    const url = safeHttpUrl(rawLink);
    if (!url) continue;

    const fullText = `${title} ${description}`.toLowerCase();
    const isRelevant = AIR_ENV_KEYWORDS.some((kw) => fullText.includes(kw));
    if (!isRelevant) continue;

    let locationName: string | null = null;
    let lat: number | null = null;
    let lng: number | null = null;
    let isInferredLocation = false;

    for (const loc of KNOWN_INDIAN_LOCATIONS) {
      const regex = new RegExp(`\\b${loc.name}\\b`, 'i');
      if (regex.test(fullText)) {
        locationName = loc.name;
        lat = loc.lat;
        lng = loc.lng;
        isInferredLocation = true;
        break;
      }
    }

    let publishedAt = new Date().toISOString();
    if (pubDateStr) {
      const parsedDate = new Date(pubDateStr);
      if (!Number.isNaN(parsedDate.getTime())) {
        publishedAt = parsedDate.toISOString();
      }
    }

    // Hash the URL to avoid colliding base64 title prefixes
    const id = `pib-${crypto.createHash('sha256').update(url).digest('hex').slice(0, 16)}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    items.push({
      id,
      title,
      description: description.slice(0, 300) + (description.length > 300 ? '...' : ''),
      url,
      publishedAt,
      source: 'Press Information Bureau (PIB)',
      category: 'Government Notification',
      locationName,
      lat,
      lng,
      isInferredLocation,
    });
  }

  return items;
}

const FAILURE_COOLDOWN_MS = 5 * 60_000;
let lastFailureAt = 0;

export async function GET(_req: NextRequest) {
  if (lastFailureAt && Date.now() - lastFailureAt < FAILURE_COOLDOWN_MS) {
    return ok([] as NewsItem[], 'PIB feed unavailable');
  }

  const pibFeedUrl = 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=6';

  try {
    const res = await fetch(pibFeedUrl, {
      headers: {
        'User-Agent': 'VayuDrishti-Environmental-Intelligence/1.0',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      lastFailureAt = Date.now();
      logger.warn('PIB RSS feed returned non-OK status', { status: res.status });
      return ok([] as NewsItem[], 'PIB feed unavailable');
    }

    lastFailureAt = 0;
    const xml = await res.text();
    const parsed = parseRssFeed(xml).slice(0, 15);
    return ok(parsed);
  } catch (err) {
    lastFailureAt = Date.now();
    logger.warn('PIB RSS feed fetch failed', { error: (err as Error).message });
    return ok([] as NewsItem[], 'PIB feed unavailable');
  }
}
