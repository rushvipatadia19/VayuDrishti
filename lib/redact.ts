/**
 * Redacts common personal data patterns before sending user-supplied text
 * to external LLMs or search APIs.
 */
export function redactPII(input: string): string {
  if (!input) return '';
  return input
    // Emails
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]')
    // Indian mobile numbers (+91 or 10-digit starting 6-9)
    .replace(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, '[REDACTED_PHONE]')
    // 12-digit ID-like numbers (e.g. Aadhaar-shaped)
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED_ID]')
    // Indian vehicle registration plates (e.g. MH12AB1234, DL 01 AB 1234)
    .replace(/\b[A-Z]{2}[\s-]?\d{1,2}[\s-]?[A-Z]{1,3}[\s-]?\d{4}\b/gi, '[REDACTED_PLATE]');
}
