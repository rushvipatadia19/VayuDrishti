'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import type {
  Analysis,
  CaseEvent,
  CaseEvidence,
  CaseMeasurement,
  CorrectiveAction,
  Incident,
  IncidentResearch,
  Reading,
  StaffProfile,
} from '@/lib/types';
import { api } from '@/lib/api';
import { getStandardsForCategory } from '@/lib/standards';
import { CaseHeader } from './CaseHeader';
import { InfoCards } from './InfoCards';
import { CaseReadingsChart } from './CaseReadingsChart';
import { AnalysisPanel } from './AnalysisPanel';
import { IncidentResearchPanel } from './IncidentResearchPanel';
import { ActionForm } from './ActionForm';
import { StatusControl } from './StatusControl';
import { Timeline } from './Timeline';
import { openPrintableCaseReport } from '@/lib/printReport';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EvidenceUploader } from './EvidenceUploader';
import { CaseResolutionPanel } from './CaseResolutionPanel';
import { CaseBriefPanel } from './CaseBriefPanel';

interface CaseViewProps {
  viewerScope?: 'owner' | 'officer';
  initialIncident: Incident;
  initialEvents: CaseEvent[];
  initialAnalysis: Analysis | null;
  initialResearch?: IncidentResearch | null;
  readings: Reading[];
  measurements?: CaseMeasurement[];
  initialTasks?: CorrectiveAction[];
  tasksSchemaReady?: boolean;
  initialEvidence?: CaseEvidence[];
  evidenceSchemaReady?: boolean;
  onRefresh?: () => void;
}

export function CaseView({
  viewerScope = 'owner',
  initialIncident,
  initialEvents,
  initialAnalysis,
  initialResearch = null,
  readings: initialReadings,
  measurements = [],
  initialTasks = [],
  tasksSchemaReady = true,
  initialEvidence = [],
  onRefresh,
}: CaseViewProps) {
  const isOfficer = viewerScope === 'officer';

  const [incident, setIncident] = useState<Incident>(initialIncident);
  const [events, setEvents] = useState<CaseEvent[]>(initialEvents);
  const [analysis, setAnalysis] = useState<Analysis | null>(initialAnalysis);
  const [research, setResearch] = useState<IncidentResearch | null>(initialResearch);
  const [tasks, setTasks] = useState<CorrectiveAction[]>(initialTasks);
  const [staff, setStaff] = useState<StaffProfile[]>([]);
  const [staffError, setStaffError] = useState<string | null>(null);
  const readings = initialReadings;
  const evidence = initialEvidence;

  const [siteMetric, setSiteMetric] = useState<string>(
    initialIncident.category === 'air' ? initialIncident.pollutant || 'PM2.5' : initialIncident.category
  );
  const [siteValue, setSiteValue] = useState('');
  const [siteUnit, setSiteUnit] = useState(initialIncident.category === 'air' ? 'µg/m³' : '');
  const [siteNote, setSiteNote] = useState('');
  const [siteSaving, setSiteSaving] = useState(false);
  const [siteMessage, setSiteMessage] = useState<string | null>(null);
  const [siteError, setSiteError] = useState<string | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [assignSaving, setAssignSaving] = useState(false);
  const [flagSaving, setFlagSaving] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');
  const [newTaskAssignee, setNewTaskAssignee] = useState('');
  const [taskSaving, setTaskSaving] = useState(false);
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    setIncident(initialIncident);
    setEvents(initialEvents);
    setAnalysis(initialAnalysis);
    setResearch(initialResearch);
    setTasks(initialTasks);
  }, [initialIncident, initialEvents, initialAnalysis, initialResearch, initialTasks]);

  useEffect(() => {
    if (!isOfficer) return;
    setStaffError(null);
    api<StaffProfile[]>('/api/officer/staff')
      .then((res) => setStaff(res || []))
      .catch((err) => {
        setStaff([]);
        setStaffError((err as Error).message || 'Could not load enrolled officers.');
      });
  }, [isOfficer]);

  async function handleAddSiteData(e: React.FormEvent) {
    e.preventDefault();
    if (siteSaving || !siteNote.trim()) return;
    setSiteSaving(true);
    setSiteError(null);
    setSiteMessage(null);
    try {
      const numeric = siteValue.trim() !== '' ? Number(siteValue) : null;
      if (numeric !== null && (!Number.isFinite(numeric) || numeric < 0)) {
        setSiteError('Enter a valid non-negative measurement value.');
        setSiteSaving(false);
        return;
      }
      const res = await api<{ event: CaseEvent; updatedIncident?: Incident }>(
        `/api/incidents/${encodeURIComponent(incident.id)}/measurements`,
        {
          method: 'POST',
          body: JSON.stringify({
            metric: numeric !== null ? siteMetric : null,
            value: numeric,
            unit: numeric !== null ? siteUnit.trim() || null : null,
            note: siteNote.trim(),
          }),
        }
      );
      if (res.updatedIncident) setIncident(res.updatedIncident);
      if (res.event) setEvents((prev) => [res.event, ...prev]);
      setSiteValue('');
      setSiteNote('');
      setSiteMessage(
        isOfficer
          ? 'Site data saved. Click Re-run Analysis to update the screening result.'
          : 'Site data added and officer notified. They can now re-analyse this case using your new reading.'
      );
      await refreshCaseFromServer();
    } catch (err) {
      setSiteError((err as Error).message || 'Failed to submit site data.');
    } finally {
      setSiteSaving(false);
    }
  }

  async function refreshCaseFromServer() {
    if (onRefresh) {
      onRefresh();
      return;
    }
    try {
      const json = await api<{
        incident?: Incident;
        events?: CaseEvent[];
        analysis?: Analysis | null;
        tasks?: CorrectiveAction[];
      }>(`/api/incidents/${encodeURIComponent(incident.id)}`);
      if (json.incident) setIncident(json.incident);
      if (Array.isArray(json.events)) setEvents(json.events);
      if (json.analysis !== undefined) setAnalysis(json.analysis);
      if (Array.isArray(json.tasks)) setTasks(json.tasks);
    } catch {
      // ignore
    }
  }

  async function handleAnalyze() {
    if (!incident || analyzing) return;
    setAnalyzing(true);
    setActionError(null);
    try {
      const data = await api<Analysis>('/api/analyze', {
        method: 'POST',
        body: JSON.stringify({ incidentId: incident.id }),
      });
      setAnalysis(data);
      await refreshCaseFromServer();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleAssignOwner(officerId: string) {
    setAssignSaving(true);
    setActionError(null);
    try {
      const updated = await api<Incident>(`/api/incidents/${encodeURIComponent(incident.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          assignedOfficerId: officerId || null,
          expectedVersion: incident.version,
        }),
      });
      setIncident(updated);
      await refreshCaseFromServer();
    } catch (err) {
      const msg = (err as Error).message;
      if (msg.toLowerCase().includes('conflict')) {
        await refreshCaseFromServer();
      }
      setActionError(msg);
    } finally {
      setAssignSaving(false);
    }
  }

  async function handleToggleFlag(field: 'isUrgent' | 'monitoringRequired', nextVal: boolean) {
    setFlagSaving(true);
    setActionError(null);
    try {
      const updated = await api<Incident>(`/api/incidents/${encodeURIComponent(incident.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          [field]: nextVal,
          expectedVersion: incident.version,
        }),
      });
      setIncident(updated);
      await refreshCaseFromServer();
    } catch (err) {
      const msg = (err as Error).message;
      if (msg.toLowerCase().includes('conflict')) {
        await refreshCaseFromServer();
      }
      setActionError(msg);
    } finally {
      setFlagSaving(false);
    }
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTaskTitle.trim() || taskSaving) return;
    setTaskSaving(true);
    setActionError(null);
    try {
      const created = await api<CorrectiveAction>(
        `/api/incidents/${encodeURIComponent(incident.id)}/actions`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: newTaskTitle.trim(),
            dueDate: newTaskDue || null,
            assigneeId: newTaskAssignee || null,
          }),
        }
      );
      setTasks((prev) => [created, ...prev]);
      setNewTaskTitle('');
      setNewTaskDue('');
      setNewTaskAssignee('');
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setTaskSaving(false);
    }
  }

  async function handleToggleTask(task: CorrectiveAction) {
    const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
    setActionError(null);
    try {
      const updated = await api<CorrectiveAction>(
        `/api/incidents/${encodeURIComponent(incident.id)}/actions`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            taskId: task.id,
            status: nextStatus,
            expectedRevision: task.revision,
          }),
        }
      );
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      setActionError((err as Error).message);
    }
  }

  async function handleOpenEvidence(evId: string) {
    try {
      const res = await api<{ signedUrl: string }>(`/api/evidence/${encodeURIComponent(evId)}`);
      if (res.signedUrl) {
        window.location.assign(res.signedUrl);
      }
    } catch (err) {
      setActionError((err as Error).message);
    }
  }

  async function handleDownloadPdf() {
    if (!incident) return;
    setPdfGenerating(true);
    setPdfError(null);
    try {
      openPrintableCaseReport({
        incident,
        events,
        analysis,
        research: isOfficer ? research : null,
        readings,
        measurements,
        tasks: isOfficer ? tasks : [],
        evidence,
        viewerScope,
        isDemo: Boolean(incident.isDemo),
      });
    } catch (err) {
      setPdfError((err as Error).message || 'Failed to open printable report.');
    } finally {
      setPdfGenerating(false);
    }
  }

  const refStandards = getStandardsForCategory(incident.category);
  const primaryStd = refStandards[0];
  const isAir = incident.category === 'air';

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-white p-4 rounded-2xl border border-[#DCE7DF] shadow-xs">
        <div className="min-w-0">
          <Link href="/cases" className="text-xs font-semibold text-[#087C68] hover:underline">
            ← {isOfficer ? 'Back to case queue' : 'Back to my reports'}
          </Link>
          <div className="text-xs text-[#4A5F55] font-mono mt-0.5 truncate">
            CASE {incident.id} · {incident.category.toUpperCase()}
          </div>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          {pdfError && <span className="text-xs text-rose-700 font-medium">{pdfError}</span>}
          <Button
            type="button"
            onClick={handleDownloadPdf}
            disabled={pdfGenerating}
            className="w-full sm:w-auto bg-[#103C32] hover:bg-[#0c2f27] text-white text-xs font-semibold px-4 py-2 rounded-full"
          >
            {pdfGenerating ? 'Generating PDF…' : 'Download Case PDF'}
          </Button>
        </div>
      </div>

      {/* Case Header & Progress Stepper */}
      <CaseHeader incident={incident} />

      {actionError && (
        <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {actionError}
        </div>
      )}

      {/* EcoSignal-inspired Two-Column Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_336px] gap-5 items-start">
        {/* Primary Column */}
        <div className="space-y-5 min-w-0">
          {/* Quantitative cards ONLY for air cases with numeric data */}
          {isAir ? (
            <InfoCards analysis={analysis} loading={analyzing} />
          ) : (
            <Card className="p-5 bg-white border-[#DCE7DF] rounded-2xl">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#087C68]">
                Complaint-Based Case ({incident.category})
              </div>
              <h2 className="text-base font-semibold text-[#103C32] mt-1">
                Awaiting field verification
              </h2>
              <p className="text-xs text-[#5B7066] mt-1">
                PM2.5/PM10 charts and thresholds do not apply to {incident.category === 'waste' ? 'waste & land' : incident.category} complaints. Assign a field officer to verify site conditions and attach evidence.
              </p>
              {measurements.length > 0 && (
                <div className="mt-4 pt-3 border-t border-[#E6EEE8] space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#103C32]">
                    Recorded Field Measurements
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {measurements.map((m) => (
                      <div key={m.id} className="rounded-xl bg-[#F7FAF8] border border-[#E3EBE5] p-3 text-xs">
                        <div className="font-semibold text-[#103C32]">
                          {m.metric}: <span className="tabular-nums">{m.value} {m.unit}</span>
                        </div>
                        <div className="text-xs text-[#5B7066] mt-0.5">
                          {m.source || 'Reporter-entered'} · {m.verificationState.replace('_', ' ')}
                        </div>
                        {m.observedAt && (
                          <div className="text-xs text-[#4A5F55] mt-0.5">
                            Observed {new Date(m.observedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* Evidence Pack */}
          {(incident.imageUrl || evidence.length > 0 || !incident.isDemo) && (
            <Card className="p-5 bg-white border-[#DCE7DF] rounded-2xl space-y-3">
              <h2 className="text-sm font-semibold text-[#103C32]">Attached Evidence (Unverified)</h2>
              {!incident.isDemo && (
                <EvidenceUploader
                  incidentId={incident.id}
                  purpose="report"
                  label="Upload a photo to this case"
                  onUploaded={() => void refreshCaseFromServer()}
                />
              )}
              {incident.isDemo && evidence.length === 0 && !incident.imageUrl && (
                <p className="text-xs text-[#5B7066]">Demo mode keeps photos as local previews only and does not upload to real storage.</p>
              )}
              {incident.imageUrl && (
                <div className="flex flex-col sm:flex-row gap-4 items-start">
                  <img
                    src={incident.imageUrl}
                    alt="User-submitted incident attachment"
                    className="w-full sm:w-48 h-32 object-cover rounded-xl border border-[#DCE7DF]"
                  />
                  <div className="text-xs text-[#5B7066] space-y-1">
                    <div className="font-semibold text-[#103C32]">Legacy attachment URL</div>
                    <div>Pending officer review — automated check does not verify authenticity.</div>
                  </div>
                </div>
              )}
              {evidence.length > 0 && (
                <div className="divide-y divide-[#EEF3EF]">
                  {evidence.map((ev) => (
                    <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#103C32] truncate">{ev.originalName}</div>
                        <div className="text-xs text-[#4A5F55]">
                          {(ev.sizeBytes / 1024).toFixed(0)} KB · {ev.verificationState}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenEvidence(ev.id)}
                        className="px-3 py-1 rounded-full bg-[#EFF5F1] text-[#103C32] font-semibold hover:bg-[#DDF0E6]"
                      >
                        Open (5m link) ↗
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* Recorded Site Measurements & Resident Data Update */}
          {(measurements.length > 0 || incident.status !== 'closed') && (
            <Card className="p-5 bg-white border-[#DCE7DF] rounded-2xl space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-[#103C32]">
                  {isOfficer ? 'Site Data & Readings' : 'Add Site Data or Reading'}
                </h2>
                <p className="text-xs text-[#5B7066]">
                  {isOfficer
                    ? 'Site measurements and resident updates attached to this case. Click Re-run Analysis below after new data arrives.'
                    : 'Found a new reading or update from the site? Add it here — your assigned officer will be notified and can re-analyse the case.'}
                </p>
              </div>
              {measurements.length > 0 && (
                <ul className="divide-y divide-[#EEF3EF] text-xs">
                  {measurements.map((m) => (
                    <li key={m.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#103C32]">
                        {m.metric}: {m.value} {m.unit}
                      </span>
                      <span className="text-[#4A5F55]">
                        {m.verificationState.replace(/_/g, ' ')} · {m.observedAt ? m.observedAt.slice(0, 10) : 'Recorded'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {incident.status !== 'closed' && (
                <form onSubmit={handleAddSiteData} className="space-y-2.5 pt-1">
                  {siteError && (
                    <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                      {siteError}
                    </div>
                  )}
                  {siteMessage && (
                    <div role="status" className="p-2.5 rounded-lg bg-[#EAF6F0] border border-[#C8DDD0] text-xs text-[#103C32]">
                      {siteMessage}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      aria-label="Measurement metric"
                      value={siteMetric}
                      onChange={(e) => setSiteMetric(e.target.value)}
                      className="px-2.5 py-2 text-xs rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
                    >
                      <option value="PM2.5">PM2.5</option>
                      <option value="PM10">PM10</option>
                      <option value="NO2">NO2</option>
                      <option value="SO2">SO2</option>
                      <option value="dB(A)">Noise dB(A)</option>
                      <option value="pH">Water pH</option>
                      <option value="other">Other observation</option>
                    </select>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={siteValue}
                      onChange={(e) => setSiteValue(e.target.value)}
                      placeholder="Value (optional)"
                      aria-label="Measurement value"
                      className="px-2.5 py-2 text-xs rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
                    />
                    <input
                      type="text"
                      value={siteUnit}
                      onChange={(e) => setSiteUnit(e.target.value)}
                      placeholder="Unit (e.g. µg/m³)"
                      aria-label="Measurement unit"
                      className="px-2.5 py-2 text-xs rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      required
                      value={siteNote}
                      onChange={(e) => setSiteNote(e.target.value)}
                      placeholder="Describe the new site data, source, or observation…"
                      aria-label="Site data note"
                      className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
                    />
                    <Button
                      type="submit"
                      disabled={siteSaving || !siteNote.trim()}
                      className="bg-[#103C32] text-white text-xs px-4 py-2 rounded-full shrink-0"
                    >
                      {siteSaving ? 'Saving…' : isOfficer ? 'Add data' : 'Send to officer'}
                    </Button>
                  </div>
                </form>
              )}
            </Card>
          )}

          {/* Historical Station Baseline Chart (Air only!) */}
          {isAir && incident.pollutant && (
            <CaseReadingsChart
              readings={readings}
              forecast={analysis?.forecast}
              pollutant={incident.pollutant}
              limit={analysis?.threshold?.limit ?? (incident.pollutant === 'PM10' ? 100 : 60)}
              loading={false}
              error={null}
              onRetry={refreshCaseFromServer}
            />
          )}

          {/* Explainable Screening Analysis (read-only for residents) */}
          <AnalysisPanel
            analysis={analysis}
            onAnalyze={handleAnalyze}
            analyzing={analyzing}
            readOnly={!isOfficer}
          />

          {/* Corrective action proof, confirmation and before/after comparison */}
          <CaseResolutionPanel
            incident={incident}
            evidence={evidence}
            isOfficer={isOfficer}
            isOwner={!isOfficer}
            onRefresh={() => void refreshCaseFromServer()}
          />

          {isOfficer && !incident.isDemo && <CaseBriefPanel incidentId={incident.id} />}

          {/* Corrective Task Checklist (Officer only, separate from CaseStatus) */}
          {isOfficer && (
            <Card className="p-5 bg-white border-[#DCE7DF] rounded-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#103C32]">Corrective Task Checklist</h2>
                  <p className="text-xs text-[#5B7066]">
                    Completing a task does not automatically close the case.
                  </p>
                </div>
                <span className="text-xs font-medium text-[#5B7066]">
                  {tasks.filter((t) => t.status === 'completed').length} / {tasks.length} complete
                </span>
              </div>

              {!tasksSchemaReady ? (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Run <code className="font-mono">002_ecosignal_integration.sql</code> in Supabase to enable persistent corrective task checklists.
                </div>
              ) : (
                <>
                  {incident.status !== 'closed' && (
                    <form onSubmit={handleCreateTask} className="grid grid-cols-1 sm:grid-cols-[1fr_140px_140px_auto] gap-2">
                      <input
                        type="text"
                        required
                        value={newTaskTitle}
                        onChange={(e) => setNewTaskTitle(e.target.value)}
                        placeholder="Add corrective task…"
                        className="px-3 py-2 text-xs rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
                      />
                      <input
                        type="date"
                        value={newTaskDue}
                        onChange={(e) => setNewTaskDue(e.target.value)}
                        aria-label="Due date"
                        className="px-2.5 py-2 text-xs rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
                      />
                      <select
                        value={newTaskAssignee}
                        onChange={(e) => setNewTaskAssignee(e.target.value)}
                        aria-label="Task assignee"
                        className="px-2.5 py-2 text-xs rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
                      >
                        <option value="">Unassigned</option>
                        {staff.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.displayName} ({st.role})
                          </option>
                        ))}
                      </select>
                      <Button
                        type="submit"
                        disabled={taskSaving || !newTaskTitle.trim()}
                        className="bg-[#103C32] text-white text-xs px-3.5 py-2 rounded-full"
                      >
                        Add
                      </Button>
                    </form>
                  )}

                  {tasks.length === 0 ? (
                    <p className="text-xs text-[#4A5F55]">No corrective tasks recorded yet.</p>
                  ) : (
                    <ul className="divide-y divide-[#EEF3EF]">
                      {tasks.map((t) => {
                        const done = t.status === 'completed';
                        return (
                          <li key={t.id} className="py-2.5 flex items-center gap-3 text-xs">
                            <input
                              type="checkbox"
                              checked={done}
                              onChange={() => handleToggleTask(t)}
                              aria-label={`Mark ${t.title} as ${done ? 'pending' : 'completed'}`}
                              className="w-4 h-4 accent-[#103C32]"
                            />
                            <div className="flex-1 min-w-0">
                              <div className={done ? 'line-through text-[#4A5F55]' : 'font-medium text-[#103C32]'}>
                                {t.title}
                              </div>
                              <div className="text-xs text-[#4A5F55]">
                                {t.assigneeName || 'Unassigned'}
                                {t.dueDate ? ` · Due ${t.dueDate}` : ''}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </Card>
          )}

          {/* Officer-Only Research Panel */}
          {isOfficer && (
            <IncidentResearchPanel
              incidentId={incident.id}
              initialResearch={research}
              onResearchCompleted={(newRes) => setResearch(newRes)}
            />
          )}

          {/* Officer Controls */}
          {isOfficer && (
            <>
              <div className="flex flex-wrap gap-2">
                <Link href={`/cases/${encodeURIComponent(incident.id)}/inspect`} className="px-3.5 py-2 rounded-full bg-[#EFF5F1] text-[#103C32] text-xs font-semibold hover:bg-[#DDF0E6]">
                  Start field inspection →
                </Link>
              </div>
              <StatusControl
                incident={incident}
                openTasksCount={tasks.filter((t) => t.status !== 'completed').length}
                actionEventsCount={events.filter((e) => e.kind === 'action').length}
                onConflictRefresh={refreshCaseFromServer}
                onStatusUpdated={async (updated) => {
                  setIncident(updated);
                  await refreshCaseFromServer();
                }}
              />
              <ActionForm
                incident={incident}
                onEventAdded={async (ev) => {
                  setEvents((prev) => [ev, ...prev]);
                  await refreshCaseFromServer();
                }}
              />
            </>
          )}

          {/* Timeline */}
          <Timeline events={events} />
        </div>

        {/* Secondary Sidebar Column */}
        <aside className="space-y-4 w-full">
          {/* What to do now */}
          <div className="rounded-xl bg-[#103C32] text-white p-5 space-y-2.5">
            <div className="text-xs uppercase tracking-wider text-[#B0EFD1] font-semibold">
              Human-in-the-loop guidance
            </div>
            <h2 className="text-base font-semibold text-white">What to do now</h2>
            <p className="text-xs text-[#DCEBE4] leading-relaxed">
              {isOfficer
                ? (incident.status === 'open'
                  ? 'Assign an officer, verify the submitted details and move this case to Under review.'
                  : incident.status === 'under_review'
                  ? 'Inspect on-site, record findings, complete corrective tasks and move to Action taken.'
                  : incident.status === 'action_taken'
                  ? 'Complete tasks, upload after-photo proof and submit the resolution for resident confirmation.'
                  : 'This case is closed and locked.')
                : (incident.status === 'open'
                  ? 'Wait for an officer to assess your report. You can add photos or details to this case at any time.'
                  : incident.status === 'under_review'
                  ? 'An officer is reviewing this case. You will be notified when an action is recorded.'
                  : incident.status === 'action_taken'
                  ? 'An action was recorded. Review the submitted proof below and choose Confirm resolution or Still unresolved.'
                  : 'This case is closed and locked.')}
            </p>
          </div>

          {/* Case Ownership & Flags (Officer only) */}
          {isOfficer && (
            <Card className="p-5 bg-white border-[#DCE7DF] rounded-2xl space-y-3">
              <h2 className="text-sm font-semibold text-[#103C32]">Case Owner &amp; Flags</h2>
              <div>
                <label htmlFor="case-owner-select" className="block text-xs text-[#5B7066] mb-1">
                  Assigned officer
                </label>
                <select
                  id="case-owner-select"
                  disabled={assignSaving}
                  value={incident.assignedOfficerId || ''}
                  onChange={(e) => handleAssignOwner(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
                >
                  <option value="">Unassigned</option>
                  {staff.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.displayName} ({st.role})
                    </option>
                  ))}
                </select>
                {staffError && (
                  <p role="alert" className="text-xs text-rose-700 mt-1">{staffError}</p>
                )}
                {!staffError && staff.length === 0 && (
                  <p className="text-xs text-[#5B7066] mt-1">No enrolled officers found yet.</p>
                )}
              </div>
              <label className="flex items-center gap-2 text-xs text-[#103C32] cursor-pointer">
                <input
                  type="checkbox"
                  disabled={flagSaving || incident.status === 'closed'}
                  checked={Boolean(incident.isUrgent)}
                  onChange={(e) => handleToggleFlag('isUrgent', e.target.checked)}
                  className="accent-rose-700"
                />
                <span>Flag as urgent (needs action)</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-[#103C32] cursor-pointer">
                <input
                  type="checkbox"
                  disabled={flagSaving || incident.status === 'closed'}
                  checked={Boolean(incident.monitoringRequired)}
                  onChange={(e) => handleToggleFlag('monitoringRequired', e.target.checked)}
                  className="accent-[#087C68]"
                />
                <span>Follow-up monitoring scheduled</span>
              </label>
            </Card>
          )}

          {/* Cited Reference Standard */}
          {primaryStd && (
            <Card className="p-5 bg-white border-[#DCE7DF] rounded-2xl space-y-3">
              <div className="text-xs uppercase tracking-wider text-[#087C68] font-semibold">
                Reference Standard
              </div>
              <h2 className="text-base font-semibold text-[#103C32]">{primaryStd.name}</h2>
              <p className="text-xs text-[#5B7066]">{primaryStd.thresholdText}</p>
              <div className="text-xs text-[#4A5F55]">{primaryStd.version}</div>
              <div className="flex flex-col gap-2 pt-1">
                <a
                  href={primaryStd.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-center px-3.5 py-2 rounded-full bg-[#EFF5F1] text-[#103C32] text-xs font-semibold hover:bg-[#DDF0E6]"
                >
                  Open primary document ↗
                </a>
                {isOfficer && (
                  <Link
                    href={`/compliance?standard=${encodeURIComponent(primaryStd.id)}`}
                    className="text-center text-xs text-[#087C68] font-medium hover:underline"
                  >
                    Open in compliance library →
                  </Link>
                )}
              </div>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
