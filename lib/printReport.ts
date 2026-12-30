import type { CasePdfData } from '@/lib/pdf';
import { formatDateOnly, formatDateTime } from '@/lib/format';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a print-styled HTML case report using the browser's native Unicode & Indic
 * text shaping (so Hindi/Marathi conjuncts, vowel signs, ₹, and µg/m³ render accurately
 * via Print -> Save as PDF).
 */
export function buildPrintableCaseReportHtml(data: CasePdfData): string {
  const {
    incident,
    events,
    analysis,
    research,
    readings,
    measurements = [],
    tasks = [],
    evidence = [],
    viewerScope = 'officer',
    isDemo = Boolean(incident.isDemo),
  } = data;

  const isResident = viewerScope === 'owner';
  const visibleEvents = isResident ? events.filter((e) => e.visibility !== 'internal') : events;
  const visibleResearch = isResident ? null : research ?? null;
  const visibleTasks = isResident ? [] : tasks;

  const rowsHtml = visibleEvents
    .map(
      (ev) => `
      <tr>
        <td>${escapeHtml(formatDateTime(ev.createdAt))}</td>
        <td>${escapeHtml(ev.kind.replace(/_/g, ' '))}</td>
        <td>${escapeHtml(ev.actorRole || 'user')}</td>
        <td>${escapeHtml(ev.text)}</td>
      </tr>`
    )
    .join('');

  const tasksHtml =
    visibleTasks.length > 0
      ? `
      <section>
        <h2>Corrective Tasks</h2>
        <table>
          <thead><tr><th>Task</th><th>Status</th><th>Due</th></tr></thead>
          <tbody>
            ${visibleTasks
              .map(
                (t) =>
                  `<tr><td>${escapeHtml(t.title)}</td><td>${escapeHtml(t.status)}</td><td>${escapeHtml(
                    t.dueDate ? formatDateOnly(t.dueDate) : '—'
                  )}</td></tr>`
              )
              .join('')}
          </tbody>
        </table>
      </section>`
      : '';

  const measHtml =
    measurements.length > 0
      ? `
      <section>
        <h2>Recorded Measurements</h2>
        <table>
          <thead><tr><th>Metric</th><th>Value</th><th>Unit</th><th>Verification</th></tr></thead>
          <tbody>
            ${measurements
              .map(
                (m) =>
                  `<tr><td>${escapeHtml(m.metric)}</td><td>${escapeHtml(String(m.value))}</td><td>${escapeHtml(
                    m.unit
                  )}</td><td>${escapeHtml(m.verificationState)}</td></tr>`
              )
              .join('')}
          </tbody>
        </table>
      </section>`
      : '';

  const evidenceHtml =
    evidence.length > 0
      ? `<section><h2>Evidence Attachments</h2><ul>${evidence
          .map(
            (e) =>
              `<li>${escapeHtml(e.originalName || e.mediaType)} — ${escapeHtml(
                formatDateOnly(e.createdAt)
              )}</li>`
          )
          .join('')}</ul></section>`
      : '';

  const analysisHtml = analysis
    ? `
      <section>
        <h2>Screening Analysis (Advisory)</h2>
        <p><strong>Data quality:</strong> ${escapeHtml(analysis.dataQuality)}</p>
        <p><strong>Z-score:</strong> ${escapeHtml(analysis.zScore == null ? 'Unavailable' : String(analysis.zScore))} · <strong>Anomaly flagged:</strong> ${analysis.isAnomaly ? 'Yes' : 'No'}</p>
        <p><strong>Threshold check:</strong> ${escapeHtml(analysis.threshold.comparisonReason)}</p>
        <p><strong>Explanation:</strong> ${escapeHtml(analysis.explanation)}</p>
        <p><strong>Suggested next step:</strong> ${escapeHtml(analysis.nextStep)}</p>
      </section>`
    : `<section><h2>Screening Analysis</h2><p>No screening analysis recorded yet.</p></section>`;

  const researchHtml = visibleResearch
    ? `
      <section>
        <h2>Similar Incidents &amp; Research (Officer Copy)</h2>
        <p>${escapeHtml(visibleResearch.summary)}</p>
      </section>`
    : '';

  const watermarkHtml = isDemo
    ? `<div class="watermark" aria-hidden="true">SAMPLE</div>`
    : '';

  const latestReading = readings.length > 0 ? readings[readings.length - 1] : null;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>VayuDrishti Report — ${escapeHtml(incident.title)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Noto Sans Devanagari", "Nirmala UI", "Mangal", "DM Sans", system-ui, -apple-system, sans-serif;
      color: #103C32;
      background: #ffffff;
      margin: 0;
      padding: 20px;
      line-height: 1.5;
      font-size: 13px;
    }
    .watermark {
      position: fixed;
      top: 42%;
      left: 50%;
      transform: translate(-50%, -50%) rotate(-32deg);
      font-size: 88px;
      font-weight: 700;
      letter-spacing: 0.2em;
      color: rgba(16, 60, 50, 0.08);
      pointer-events: none;
      z-index: 0;
    }
    header {
      border-bottom: 2px solid #103C32;
      padding-bottom: 10px;
      margin-bottom: 16px;
    }
    h1 { font-size: 22px; margin: 4px 0 6px; color: #103C32; }
    h2 { font-size: 15px; margin: 18px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #DCE7DF; color: #103C32; }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 16px;
      background: #F7FAF8;
      border: 1px solid #DCE7DF;
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 14px;
    }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; page-break-inside: auto; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th, td {
      border: 1px solid #DCE7DF;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
      font-size: 12px;
      word-break: break-word;
    }
    th { background: #EAF6F0; font-weight: 600; }
    p { margin: 4px 0; white-space: pre-wrap; word-break: break-word; }
    .disclaimer {
      margin-top: 22px;
      padding-top: 10px;
      border-top: 1px solid #DCE7DF;
      font-size: 12px;
      color: #4A5F55;
    }
    .print-actions { margin-bottom: 14px; }
    .print-actions button {
      background: #103C32;
      color: #ffffff;
      border: 0;
      padding: 8px 16px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    @media print {
      body { padding: 0; }
      .print-actions { display: none !important; }
    }
  </style>
</head>
<body>
  ${watermarkHtml}
  <div class="print-actions">
    <button type="button" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <header>
    <div><strong>VayuDrishti (वायुदृष्टि)</strong> · Environmental Case Report ${isDemo ? '· SAMPLE' : ''} ${isResident ? '· Resident Copy' : '· Officer Copy'}</div>
    <h1>${escapeHtml(incident.title)}</h1>
    <div>Generated ${escapeHtml(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }))} IST</div>
  </header>

  <div class="meta-grid">
    <div><strong>Case ID:</strong> ${escapeHtml(incident.id)}</div>
    <div><strong>Status:</strong> ${escapeHtml(incident.status.replace(/_/g, ' '))}</div>
    <div><strong>Category:</strong> ${escapeHtml(incident.category)}</div>
    <div><strong>Location:</strong> ${escapeHtml(incident.locationName || 'Not specified')}</div>
    <div><strong>Created:</strong> ${escapeHtml(formatDateTime(incident.createdAt))}</div>
    <div><strong>Updated:</strong> ${escapeHtml(formatDateTime(incident.updatedAt || incident.createdAt))}</div>
    ${incident.lat != null && incident.lng != null ? `<div><strong>Coordinates:</strong> ${escapeHtml(`${incident.lat.toFixed(4)}, ${incident.lng.toFixed(4)}`)}</div>` : ''}
    ${latestReading ? `<div><strong>Latest historical station reading:</strong> ${escapeHtml(`${formatDateOnly(latestReading.measuredAt)}: ${latestReading.pollutant} ${latestReading.value} µg/m³`)}</div>` : ''}
  </div>

  <section>
    <h2>Reported Description</h2>
    <p>${escapeHtml(incident.description || 'No description provided.')}</p>
  </section>

  ${analysisHtml}
  ${measHtml}
  ${evidenceHtml}
  ${tasksHtml}
  ${researchHtml}

  <section>
    <h2>Case Timeline</h2>
    ${
      visibleEvents.length === 0
        ? '<p>No timeline events recorded.</p>'
        : `<table><thead><tr><th>When</th><th>Event</th><th>Role</th><th>Details</th></tr></thead><tbody>${rowsHtml}</tbody></table>`
    }
  </section>

  <div class="disclaimer">
    Automated screening findings support human review and are not official regulatory decisions. Historical station readings represent 2015–2020 baseline records, not live streams.
  </div>
</body>
</html>`;
}

export function openPrintableCaseReport(data: CasePdfData): void {
  const html = buildPrintableCaseReportHtml(data);

  // Use a hidden same-origin iframe instead of window.open so browsers never block it as a pop-up,
  // while keeping native Unicode/Devanagari shaping when saving as PDF.
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        return;
      }
      win.focus();
      win.print();
    } finally {
      cleanup();
    }
  };

  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}
