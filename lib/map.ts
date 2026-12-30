export interface MapPointInput {
  id: string;
  lat: number | null;
  lng: number | null;
  category: string;
  status: string;
  createdAt: string;
  areaLabel?: string;
}

export interface MapCluster {
  key: string;
  lat: number;
  lng: number;
  count: number;
  categories: Record<string, number>;
  ids: string[];
}

export function validPoint(lat: unknown, lng: unknown): lat is number {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/** Deterministic grid clustering for map pins (prevents thousands of DOM nodes). */
export function clusterPoints(items: MapPointInput[], cellDegrees = 0.25): { clusters: MapCluster[]; unclustered: MapPointInput[] } {
  const buckets = new Map<string, MapCluster>();
  const unclustered: MapPointInput[] = [];
  for (const item of items) {
    if (!validPoint(item.lat, item.lng)) {
      unclustered.push(item);
      continue;
    }
    const itemLat = item.lat as number;
    const itemLng = item.lng as number;
    const row = Math.round(itemLat / cellDegrees);
    const col = Math.round(itemLng / cellDegrees);
    const key = `${row}:${col}`;
    const lat = row * cellDegrees;
    const lng = col * cellDegrees;
    let c = buckets.get(key);
    if (!c) {
      c = { key, lat, lng, count: 0, categories: {}, ids: [] };
      buckets.set(key, c);
    }
    c.count += 1;
    c.categories[item.category] = (c.categories[item.category] ?? 0) + 1;
    if (c.ids.length < 50) c.ids.push(item.id);
    // Running centroid keeps the marker near the members
    const prevCount = c.count - 1;
    c.lat = (c.lat * prevCount + itemLat) / c.count;
    c.lng = (c.lng * prevCount + itemLng) / c.count;
  }
  const clusters = [...buckets.values()].filter((c) => c.count > 1);
  const singles = [...buckets.values()].filter((c) => c.count === 1);
  for (const s of singles) {
    const original = items.find((i) => i.id === s.ids[0]);
    if (original) unclustered.push(original);
  }
  return { clusters, unclustered };
}

export interface PublicAreaCell {
  key: string;
  lat: number;
  lng: number;
  count: number;
  categories: Record<string, number>;
  areaLabel: string;
}

/**
 * Public-safe aggregation: coarse grid cells only, with a minimum group size.
 * Sparse cells are suppressed so exact report locations cannot be reconstructed.
 */
export function aggregatePublicCells(
  items: MapPointInput[],
  opts: { cellDegrees: number; minGroupSize: number }
): { cells: PublicAreaCell[]; suppressedCount: number; totalLocated: number } {
  const buckets = new Map<string, { count: number; latSum: number; lngSum: number; categories: Record<string, number>; labels: Map<string, number> }>();
  let totalLocated = 0;
  for (const item of items) {
    if (!validPoint(item.lat, item.lng)) continue;
    const itemLat = item.lat as number;
    const itemLng = item.lng as number;
    totalLocated += 1;
    const row = Math.floor(itemLat / opts.cellDegrees);
    const col = Math.floor(itemLng / opts.cellDegrees);
    const key = `${row}:${col}`;
    let b = buckets.get(key);
    if (!b) {
      b = { count: 0, latSum: 0, lngSum: 0, categories: {}, labels: new Map() };
      buckets.set(key, b);
    }
    b.count += 1;
    b.latSum += itemLat;
    b.lngSum += itemLng;
    b.categories[item.category] = (b.categories[item.category] ?? 0) + 1;
    const label = item.areaLabel || 'Area';
    b.labels.set(label, (b.labels.get(label) ?? 0) + 1);
  }

  const cells: PublicAreaCell[] = [];
  let suppressedCount = 0;
  for (const [key, b] of buckets) {
    if (b.count < opts.minGroupSize) {
      suppressedCount += 1;
      continue;
    }
    let topLabel = 'Area';
    let topN = 0;
    for (const [label, n] of b.labels) {
      if (n > topN) {
        topLabel = label;
        topN = n;
      }
    }
    cells.push({
      key,
      lat: +(b.latSum / b.count).toFixed(4),
      lng: +(b.lngSum / b.count).toFixed(4),
      count: b.count,
      categories: b.categories,
      areaLabel: topLabel,
    });
  }
  cells.sort((a, b) => b.count - a.count);
  return { cells, suppressedCount, totalLocated };
}
