import { NextRequest } from 'next/server';
import crypto from 'node:crypto';
import { ok } from '@/lib/response';
import { logger } from '@/lib/logger';
import { listBulletins, saveBulletin } from '@/lib/vd';
import { PIB_FEEDS, parseRss, type NewsItem } from '@/lib/bulletins';

export type { NewsItem };
export const dynamic = 'force-dynamic';

// Last valid archive kept in memory so a provider outage never empties the cache.
let lastValidItems: NewsItem[] = [];
let lastFailureAt = 0;
let lastDiagnostics = { checkedAt: 0, feeds: [] as { url: string; ok: boolean; count: number; status?: number }[] };

function bulletinToNewsItem(b: Awaited<ReturnType<typeof listBulletins>>[number]): NewsItem {
  return {
    id: `pib-${crypto.createHash('sha256').update(b.sourceUrl).digest('hex').slice(0, 16)}`,
    title: b.title,
    description: b.description || '',
    url: b.sourceUrl,
    publishedAt: b.publishedAt,
    source: b.sourceName,
    category: b.category,
    locationName: b.locationName,
    lat: b.lat,
    lng: b.lng,
    isInferredLocation: b.isInferredLocation,
    origin: b.origin,
    retrievedAt: b.retrievedAt,
  };
}

async function fetchFeed(feed: { url: string; name: string }): Promise<{ items: NewsItem[]; status?: number }> {
  try {
    const res = await fetch(feed.url, {
      headers: { 'User-Agent': 'VayuDrishti-Environmental-Intelligence/1.0', Accept: 'application/rss+xml, application/xml, text/xml' },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (!res.ok) return { items: [], status: res.status };
    const xml = (await res.text()).slice(0, 1_500_000);
    return { items: parseRss(xml, feed.url, feed.name) };
  } catch {
    return { items: [] };
  }
}

/**
 * GET /api/news
 * 1. Serves genuine cached bulletins from vd_bulletins.
 * 2. On first run or empty archive, reads allowlisted official PIB RSS feeds (no API key),
 *    validates sources/dates and caches valid items. Never deletes the cache on an empty refresh
 *    and never invents a publication date.
 */
export async function GET(_req: NextRequest) {
  // 1) Cached bulletins (admin-verified archive, imported PIB releases, or previously cached RSS)
  try {
    const rows = await listBulletins(60);
    if (rows.length > 0) {
      const items = rows.map(bulletinToNewsItem);
      lastValidItems = items;
      return ok(items);
    }
  } catch {
    // fall through to RSS
  }

  // 2) Official RSS feeds when the archive is empty
  if (lastFailureAt && Date.now() - lastFailureAt < 2 * 60_000 && lastValidItems.length > 0) {
    return ok(lastValidItems, 'Cached bulletins (feed temporarily unavailable)');
  }

  const feedResults = await Promise.all(PIB_FEEDS.map((f) => fetchFeed(f).then((r) => ({ feed: f, ...r }))));
  lastDiagnostics = {
    checkedAt: Date.now(),
    feeds: feedResults.map((r) => ({ url: r.feed.url, ok: r.items.length > 0, count: r.items.length, status: r.status })),
  };

  const merged: NewsItem[] = [];
  const seen = new Set<string>();
  for (const r of feedResults) {
    for (const item of r.items) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      merged.push(item);
    }
  }
  merged.sort((a, b) => (b.publishedAt ? Date.parse(b.publishedAt) : 0) - (a.publishedAt ? Date.parse(a.publishedAt) : 0));

  if (merged.length > 0) {
    lastFailureAt = 0;
    lastValidItems = merged.slice(0, 60);
    // Best-effort cache of validated official RSS rows; never required for serving.
    await Promise.all(
      lastValidItems.slice(0, 40).map((item) =>
        saveBulletin({
          sourceUrl: item.url,
          sourceName: item.source,
          title: item.title,
          description: item.description,
          category: item.category,
          publishedAt: item.publishedAt,
          locationName: item.locationName,
          lat: item.lat,
          lng: item.lng,
          isInferredLocation: item.isInferredLocation,
          origin: 'rss',
        }).catch(() => null)
      )
    );
    return ok(lastValidItems);
  }

  lastFailureAt = Date.now();
  logger.warn('No PIB bulletins available from archive or feed', { feeds: lastDiagnostics.feeds.map((f) => ({ status: f.status, count: f.count })) });
  if (lastValidItems.length > 0) {
    return ok(lastValidItems, 'Cached bulletins (refresh failed; showing last valid archive)');
  }
  return ok([], 'No verified bulletins are available right now. An administrator can import an official PIB release URL in Admin.');
}
