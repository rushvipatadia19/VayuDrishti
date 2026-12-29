import { jsPDF } from 'jspdf';
import type {
  Analysis,
  CaseEvent,
  CaseEvidence,
  CaseMeasurement,
  CorrectiveAction,
  Incident,
  IncidentResearch,
  Reading,
} from '@/lib/types';
import { formatDateOnly, formatDateTime } from '@/lib/format';

export interface CasePdfData {
  incident: Incident;
  events: CaseEvent[];
  analysis: Analysis | null;
  research?: IncidentResearch | null;
  readings: Reading[];
  measurements?: CaseMeasurement[];
  tasks?: CorrectiveAction[];
  evidence?: CaseEvidence[];
  viewerScope?: 'owner' | 'officer';
  isDemo?: boolean;
  resolveSignedEvidenceUrl?: (evidenceId: string) => Promise<string | null>;
}

/**
 * Clean printable ASCII-safe fallback when no local Devanagari TTF font is loaded,
 * preventing Helvetica from emitting garbled mojibake glyphs.
 */
function sanitizeForBuiltinFont(text: string): string {
  return text
    .replace(/वायुदृष्टि/g, 'VayuDrishti')
    .replace(/µg\/m³/g, 'ug/m3')
    .replace(/₹/g, 'INR ')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '?');
}

async function tryLoadUnicodeFont(doc: jsPDF): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const res = await fetch('/fonts/NotoSansDevanagari-Regular.ttf');
    if (!res.ok) return false;
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const b64 = btoa(binary);
    doc.addFileToVFS('NotoSansDevanagari-Regular.ttf', b64);
    doc.addFont('NotoSansDevanagari-Regular.ttf', 'NotoDevanagari', 'normal');
    doc.setFont('NotoDevanagari', 'normal');
    return true;
  } catch {
    return false;
  }
}

export async function generateCasePdf(data: CasePdfData): Promise<void> {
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
    resolveSignedEvidenceUrl,
  } = data;

  const isResidentPdf = viewerScope === 'owner';
  const visibleEvents = isResidentPdf
    ? events.filter((e) => e.visibility !== 'internal')
    : events;
  const visibleResearch = isResidentPdf ? null : research ?? null;
  const visibleTasks = isResidentPdf ? [] : tasks;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const hasUnicodeFont = await tryLoadUnicodeFont(doc);
  const safe = (input: string) => (hasUnicodeFont ? input : sanitizeForBuiltinFont(input));
  const useFont = (style: 'normal' | 'bold' | 'italic') => {
    if (hasUnicodeFont) doc.setFont('NotoDevanagari', 'normal');
    else doc.setFont('helvetica', style);
  };

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - 18;
  let y = margin;

  function drawHeader() {
    useFont('normal');
    doc.setFontSize(8.5);
    doc.setTextColor(74, 95, 85);
    doc.text(safe('VayuDrishti · Environmental Case Report'), margin, 10);
    doc.text(
      safe(`Generated ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`),
      pageWidth - margin,
      10,
      { align: 'right' }
    );
    doc.setDrawColor(210, 222, 214);
    doc.line(margin, 12.5, pageWidth - margin, 12.5);
    y = 18;
  }

  function ensureSpace(neededMm: number, onNewPage?: () => void) {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      drawHeader();
      onNewPage?.();
    }
  }

  function drawSectionHeading(title: string) {
    ensureSpace(12);
    useFont('bold');
    doc.setFontSize(11);
    doc.setTextColor(16, 60, 50);
    doc.text(safe(title), margin, y);
    y += 2;
    doc.setDrawColor(16, 60, 50);
    doc.setLineWidth(0.35);
    doc.line(margin, y, margin + contentWidth, y);
    doc.setLineWidth(0.2);
    y += 5;
  }

  function drawMeasuredBox(lines: string[], fillRgb: [number, number, number], borderRgb: [number, number, number], fontSize = 9, lineHeight = 4.6) {
    useFont('normal');
    doc.setFontSize(fontSize);
    const pad = 4;
    const needed = lines.length * lineHeight + pad * 2;
    ensureSpace(Math.min(needed, 45));

    // Paginate cleanly if a single box exceeds remaining height
    let idx = 0;
    while (idx < lines.length) {
      const maxLines = Math.max(1, Math.floor((bottomLimit - y - pad * 2) / lineHeight));
      const chunk = lines.slice(idx, idx + maxLines);
      const boxH = chunk.length * lineHeight + pad * 2;
      doc.setFillColor(...fillRgb);
      doc.setDrawColor(...borderRgb);
      doc.roundedRect(margin, y, contentWidth, boxH, 1.8, 1.8, 'FD');
      doc.setTextColor(28, 45, 38);
      chunk.forEach((line, i) => {
        doc.text(line, margin + pad, y + pad + 3 + i * lineHeight);
      });
      y += boxH + 4;
      idx += chunk.length;
      if (idx < lines.length) {
        doc.addPage();
        drawHeader();
      }
    }
  }

  // ---- COVER SUMMARY ----
  drawHeader();

  useFont('bold');
  doc.setFontSize(17);
  doc.setTextColor(16, 60, 50);
  doc.text(safe(isDemo ? 'Case Report (Sample Data)' : 'Environmental Case Report'), margin, y);
  y += 7;

  const titleLines = doc.splitTextToSize(safe(incident.title), contentWidth);
  useFont('bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 46, 37);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 5.2 + 3;

  const catLabel = incident.category === 'waste' ? 'Waste & land' : incident.category;
  const coordsLabel =
    incident.lat !== null && incident.lng !== null
      ? `${incident.lat.toFixed(4)}, ${incident.lng.toFixed(4)}`
      : 'No coordinates recorded';

  const summaryRows = [
    `Case ID: ${incident.id}`,
    `Status: ${incident.status.replace('_', ' ')}   |   Category: ${catLabel}`,
    `Location: ${incident.locationName} (${coordsLabel})`,
    `Owner: ${incident.assignedOfficerName || 'Unassigned'}   |   Submitted: ${formatDateTime(incident.createdAt)}`,
    `Last updated: ${formatDateTime(incident.updatedAt || incident.createdAt)}`,
    incident.pollutant
      ? `Air measurement: ${incident.pollutant} ${incident.reportedValue !== null ? `${incident.reportedValue} µg/m³` : '(not provided)'}`
      : 'Air pollutant: Not applicable for this category',
  ].map(safe);
  drawMeasuredBox(summaryRows, [244, 248, 245], [206, 222, 212], 9, 4.8);

  // ---- FULL COMPLAINT DESCRIPTION ----
  drawSectionHeading('Complaint Description');
  const descLines = doc.splitTextToSize(
    safe(incident.description?.trim() || 'No written description provided.'),
    contentWidth - 8
  );
  drawMeasuredBox(descLines, [252, 252, 250], [220, 228, 222], 9, 4.7);

  // ---- NON-AIR / RECORDED MEASUREMENTS ----
  if (measurements.length > 0) {
    drawSectionHeading('Recorded Measurements');
    const mLines = measurements.flatMap((m) =>
      doc.splitTextToSize(
        safe(`${m.metric}: ${m.value} ${m.unit} (${m.verificationState.replace('_', ' ')}) — ${m.source || 'Reporter-entered'}${m.observedAt ? ` · ${formatDateTime(m.observedAt)}` : ''}`),
        contentWidth - 8
      )
    );
    drawMeasuredBox(mLines, [248, 251, 249], [212, 226, 218], 8.5, 4.5);
  }

  // ---- EVIDENCE (SIGNED URLS OR LEGACY URL) ----
  if (incident.imageUrl || evidence.length > 0) {
    drawSectionHeading('Evidence');
    if (evidence.length > 0) {
      for (const ev of evidence) {
        ensureSpace(10);
        useFont('normal');
        doc.setFontSize(8.5);
        doc.setTextColor(40, 56, 48);
        doc.text(
          safe(`${ev.originalName} (${Math.round(ev.sizeBytes / 1024)} KB, ${ev.verificationState})`),
          margin,
          y
        );
        y += 4.5;
        if (resolveSignedEvidenceUrl && ev.mediaType.startsWith('image/')) {
          try {
            const signedUrl = await resolveSignedEvidenceUrl(ev.id);
            if (signedUrl) {
              const res = await fetch(signedUrl);
              if (res.ok) {
                const blob = await res.blob();
                const b64 = await blobToBase64(blob);
                ensureSpace(48);
                doc.addImage(b64, blob.type.includes('png') ? 'PNG' : 'JPEG', margin, y, 64, 42);
                y += 46;
              }
            }
          } catch {
            // Leave metadata entry intact if browser blocks image fetch
          }
        }
      }
    }
    if (incident.imageUrl) {
      try {
        const res = await fetch(incident.imageUrl);
        if (res.ok) {
          const blob = await res.blob();
          const b64 = await blobToBase64(blob);
          ensureSpace(48);
          doc.addImage(b64, blob.type.includes('png') ? 'PNG' : 'JPEG', margin, y, 64, 42);
          y += 46;
        }
      } catch {
        useFont('italic');
        doc.setFontSize(8.5);
        doc.setTextColor(120, 70, 70);
        doc.text(safe('Legacy image attachment could not be embedded automatically.'), margin, y);
        y += 5;
      }
    }
  }

  // ---- SCREENING RESULT ----
  drawSectionHeading('Screening Analysis');
  if (analysis) {
    const aLines = [
      `Standard: ${analysis.standardRef.name} (${analysis.standardRef.clause})`,
      `Limit: ${analysis.threshold.limit !== null ? `${analysis.threshold.limit} ${analysis.threshold.unit ?? ''}` : 'N/A'} | Observed: ${analysis.threshold.observed !== null ? `${analysis.threshold.observed} ${analysis.threshold.unit ?? ''}` : 'N/A'} | Status: ${analysis.threshold.comparisonStatus}`,
      `Sub-index: ${analysis.currentAqi ?? 'N/A'} (${analysis.aqiBucket ?? 'Unavailable'}) | Data quality: ${analysis.dataQuality}`,
      `Z-score: ${analysis.zScore !== null ? analysis.zScore.toFixed(2) : 'N/A'} | Unusual: ${analysis.isAnomaly ? 'Yes' : 'No'}`,
      '',
      ...doc.splitTextToSize(`Explanation: ${analysis.explanation}`, contentWidth - 8),
      '',
      ...doc.splitTextToSize(`Recommended next step: ${isResidentPdf ? 'An officer will review this screening with field checks.' : analysis.nextStep}`, contentWidth - 8),
    ].map(safe);
    drawMeasuredBox(aLines, [250, 252, 250], [206, 222, 212], 8.5, 4.5);
  } else {
    drawMeasuredBox([safe('No automated screening has been run on this case yet.')], [250, 250, 248], [225, 228, 225], 8.5, 4.5);
  }

  // ---- HISTORICAL READINGS ----
  if (readings.length > 0) {
    drawSectionHeading('Station Historical Baseline (Recent Readings)');
    const sample = readings.slice(-10);
    const drawTableHeader = () => {
      useFont('bold');
      doc.setFontSize(8.5);
      doc.setFillColor(235, 242, 238);
      doc.rect(margin, y, contentWidth, 6.5, 'F');
      doc.setTextColor(16, 60, 50);
      doc.text('Date', margin + 2, y + 4.5);
      doc.text('Pollutant', margin + 45, y + 4.5);
      doc.text(safe('Value (µg/m³)'), margin + 88, y + 4.5);
      doc.text('Sub-index band', margin + 132, y + 4.5);
      y += 6.5;
    };
    drawTableHeader();
    for (const r of sample) {
      ensureSpace(6, drawTableHeader);
      useFont('normal');
      doc.setFontSize(8.5);
      doc.setTextColor(35, 50, 44);
      doc.text(safe(formatDateOnly(r.measuredAt)), margin + 2, y + 4.2);
      doc.text(safe(r.pollutant), margin + 45, y + 4.2);
      doc.text(String(r.value), margin + 88, y + 4.2);
      doc.text(safe(r.aqiBucket || '—'), margin + 132, y + 4.2);
      doc.setDrawColor(235, 240, 237);
      doc.line(margin, y + 5.8, margin + contentWidth, y + 5.8);
      y += 5.8;
    }
    y += 4;
  }

  // ---- OFFICER-ONLY CORRECTIVE TASKS ----
  if (visibleTasks.length > 0) {
    drawSectionHeading('Corrective Tasks');
    const tLines = visibleTasks.flatMap((t) =>
      doc.splitTextToSize(
        safe(`[${t.status.toUpperCase()}] ${t.title} — Owner: ${t.assigneeName || 'Unassigned'}${t.dueDate ? ` · Due ${t.dueDate}` : ''}`),
        contentWidth - 8
      )
    );
    drawMeasuredBox(tLines, [248, 250, 249], [216, 226, 220], 8.5, 4.5);
  }

  // ---- TIMELINE TABLE (REPEATING HEADERS, INTERNAL NOTES REDACTED FOR RESIDENTS) ----
  drawSectionHeading(isResidentPdf ? 'Case Progress Timeline' : 'Complete Audit Timeline');
  if (visibleEvents.length === 0) {
    drawMeasuredBox([safe('No timeline events recorded yet.')], [250, 250, 248], [225, 228, 225], 8.5, 4.5);
  } else {
    const drawTimelineHeader = () => {
      useFont('bold');
      doc.setFontSize(8.5);
      doc.setFillColor(235, 242, 238);
      doc.rect(margin, y, contentWidth, 6.5, 'F');
      doc.setTextColor(16, 60, 50);
      doc.text('Date (IST)', margin + 2, y + 4.5);
      doc.text('Type', margin + 40, y + 4.5);
      doc.text('Details', margin + 70, y + 4.5);
      y += 6.5;
    };
    drawTimelineHeader();
    for (const ev of visibleEvents) {
      const detailRaw =
        ev.text || (ev.fromStatus ? `Status changed: ${ev.fromStatus} -> ${ev.toStatus}` : 'Event recorded');
      const wrapped = doc.splitTextToSize(safe(detailRaw), contentWidth - 72);
      const rowH = Math.max(6.5, wrapped.length * 4 + 2.5);
      ensureSpace(rowH, drawTimelineHeader);
      useFont('normal');
      doc.setFontSize(8);
      doc.setTextColor(40, 55, 48);
      doc.text(safe(formatDateTime(ev.createdAt)), margin + 2, y + 4.2);
      doc.text(safe(ev.kind.replace('_', ' ')), margin + 40, y + 4.2);
      wrapped.forEach((line: string, i: number) => {
        doc.text(line, margin + 70, y + 4.2 + i * 4);
      });
      doc.setDrawColor(235, 240, 237);
      doc.line(margin, y + rowH, margin + contentWidth, y + rowH);
      y += rowH;
    }
    y += 4;
  }

  // ---- OFFICER-ONLY RESEARCH SOURCES ----
  if (visibleResearch) {
    drawSectionHeading('Research Summary & Sources');
    const rLines = [
      ...doc.splitTextToSize(safe(visibleResearch.summary), contentWidth - 8),
      '',
      ...visibleResearch.sources.flatMap((s) =>
        doc.splitTextToSize(safe(`[${s.id}] ${s.title} — ${s.url}`), contentWidth - 8)
      ),
    ];
    drawMeasuredBox(rLines, [249, 251, 250], [216, 226, 220], 8.2, 4.3);
  }

  // ---- DISCLAIMER ----
  ensureSpace(18);
  const discLines = doc.splitTextToSize(
    safe(
      'Disclaimer: Automated screening and comparisons in VayuDrishti support human officer review and are not official legal or regulatory decisions. Historical air-quality baseline data covers 2015-2020 and is not a live sensor stream.'
    ),
    contentWidth
  );
  useFont('italic');
  doc.setFontSize(8);
  doc.setTextColor(90, 102, 95);
  doc.text(discLines, margin, y);

  // ---- STAMP WATERMARK + PAGE X OF Y ON EVERY PAGE ----
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    if (isDemo) {
      doc.saveGraphicsState();
      useFont('bold');
      doc.setFontSize(54);
      doc.setTextColor(215, 225, 220);
      doc.text('SAMPLE', pageWidth / 2, pageHeight / 2, {
        align: 'center',
        angle: 38,
      });
      doc.restoreGraphicsState();
    }
    useFont('normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 112, 105);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 8, {
      align: 'right',
    });
  }

  doc.save(`VayuDrishti-Case-${incident.id}.pdf`);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
