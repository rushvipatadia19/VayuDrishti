export function formatDate(isoString: string): string {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }).format(d);
  } catch {
    return isoString;
  }
}

export const formatDateTime = formatDate;

export function formatDateShort(isoString: string | null | undefined): string {
  if (!isoString) return 'Date not stated';
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return 'Date not stated';
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(d);
  } catch {
    return 'Date not stated';
  }
}

export const formatDateOnly = formatDateShort;

export function formatNumber(val: number | null | undefined, decimals = 1): string {
  if (val === null || val === undefined || isNaN(val)) return '—';
  return val.toFixed(decimals);
}

