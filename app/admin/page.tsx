'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/AuthContext';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';

interface OfficerRequest {
  id: string;
  applicantId: string;
  applicantName?: string;
  applicantEmail?: string;
  departmentId: string;
  departmentName?: string;
  jurisdiction?: string;
  objectKey?: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  reason: string | null;
  submittedAt: string;
}

interface CardPreviewState {
  requestId: string;
  label: string;
  url: string | null;
  isPdf: boolean;
  loading: boolean;
  error: string | null;
  zoom: number;
}

interface Department {
  id: string;
  name: string;
  jurisdiction: string;
  categories: string[];
  enabled: boolean;
  responseMinutes: number | null;
}

export default function AdminPage() {
  const { user, role, authState, loading: authLoading } = useAuth();
  const [requests, setRequests] = useState<OfficerRequest[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [reviewedCards, setReviewedCards] = useState<Record<string, boolean>>({});
  const [confirmedCards, setConfirmedCards] = useState<Record<string, boolean>>({});
  const [preview, setPreview] = useState<CardPreviewState | null>(null);
  const [deptName, setDeptName] = useState('');
  const [deptJurisdiction, setDeptJurisdiction] = useState('');
  const [deptCats, setDeptCats] = useState<string[]>(['air']);
  const [deptMins, setDeptMins] = useState('');
  const [bulletinUrl, setBulletinUrl] = useState('');
  const [jobRunning, setJobRunning] = useState(false);
  const [jobResult, setJobResult] = useState<string | null>(null);

  const isAdmin = Boolean(user) && authState === 'verified' && role === 'admin';

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([api<OfficerRequest[]>('/api/admin/officer-requests'), api<Department[]>('/api/admin/departments')])
      .then(([reqs, depts]) => {
        setRequests(reqs || []);
        setDepartments(depts || []);
      })
      .catch((err) => setError((err as Error).message || 'Could not load admin data.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (authLoading) return;
    if (isAdmin) load();
    else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, isAdmin]);

  async function decide(req: OfficerRequest, decision: 'approved' | 'rejected' | 'suspended') {
    setActionMsg(null);
    setError(null);
    try {
      await api(`/api/admin/officer-requests/${encodeURIComponent(req.id)}`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason: reasons[req.id]?.trim() || undefined }),
      });
      setActionMsg(`Recorded ${decision} for ${req.applicantEmail || req.applicantId}.`);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function viewCard(req: OfficerRequest) {
    setError(null);
    const label = req.applicantName || req.applicantEmail || 'Applicant';
    setPreview({ requestId: req.id, label, url: null, isPdf: false, loading: true, error: null, zoom: 1 });
    try {
      const res = await api<{ signedUrl: string; isPdf?: boolean; mediaType?: string }>(
        `/api/admin/officer-requests/${encodeURIComponent(req.id)}/card`
      );
      if (!res?.signedUrl) {
        setPreview({
          requestId: req.id,
          label,
          url: null,
          isPdf: false,
          loading: false,
          error: 'No preview URL was returned for this department card.',
          zoom: 1,
        });
        return;
      }
      const isPdf = Boolean(res.isPdf || res.mediaType === 'application/pdf' || /\.pdf(\?|$)/i.test(res.signedUrl));
      setReviewedCards((prev) => ({ ...prev, [req.id]: true }));
      setPreview({ requestId: req.id, label, url: res.signedUrl, isPdf, loading: false, error: null, zoom: 1 });
    } catch (err) {
      setPreview({
        requestId: req.id,
        label,
        url: null,
        isPdf: false,
        loading: false,
        error: (err as Error).message || 'Could not load department ID card preview.',
        zoom: 1,
      });
    }
  }

  async function createDepartment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api('/api/admin/departments', {
        method: 'POST',
        body: JSON.stringify({
          name: deptName.trim(),
          jurisdiction: deptJurisdiction.trim(),
          categories: deptCats,
          responseMinutes: deptMins ? Number(deptMins) : null,
        }),
      });
      setDeptName('');
      setDeptJurisdiction('');
      setDeptMins('');
      setActionMsg('Department created.');
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function importBulletin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setActionMsg(null);
    try {
      const item = await api<{ title: string }>('/api/admin/bulletins', {
        method: 'POST',
        body: JSON.stringify({ url: bulletinUrl.trim() }),
      });
      setActionMsg(`Imported official release: ${item.title}`);
      setBulletinUrl('');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function runJobsNow() {
    setJobRunning(true);
    setError(null);
    setJobResult(null);
    try {
      const res = await api<{
        escalation?: { escalated?: number; checked?: number } | null;
        reminders?: { reminded?: number } | null;
        watchlists?: { created?: number; checked?: number } | null;
        idPurge?: { purged?: number; checked?: number } | null;
        ranAt?: string;
      }>('/api/admin/jobs/run', { method: 'POST' });
      setJobResult(
        `Jobs completed: ${res.escalation?.escalated ?? 0} escalated, ${res.reminders?.reminded ?? 0} reminders, ${res.watchlists?.created ?? 0} watchlist alerts, ${res.idPurge?.purged ?? 0} expired ID cards purged.`
      );
    } catch (err) {
      setError((err as Error).message || 'Could not run background jobs.');
    } finally {
      setJobRunning(false);
    }
  }

  if (authLoading || loading) return <Skeleton className="h-72 w-full rounded-2xl" />;

  if (!user || !isAdmin) {
    return (
      <Card className="max-w-lg mx-auto my-12 p-6 text-center space-y-3">
        <h1 className="text-xl font-semibold text-[#103C32]">Administrator access required</h1>
        <p className="text-sm text-[#5B7066]">
          There is no public admin signup. Admin accounts are provisioned by the project owner with bootstrap-admin.sql.
        </p>
        <Link href="/login" className="inline-block px-5 py-2 rounded-full bg-[#103C32] text-white text-sm font-semibold">Sign in as admin</Link>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-[#087C68] font-semibold">Administration</div>
          <h1 className="text-2xl font-serif text-[#103C32]">Verification, routing and bulletins</h1>
          <p className="text-sm text-[#5B7066]">Approve or suspend officer applicants, configure departments and response targets, and verify official bulletin links.</p>
        </div>
        <Button
          type="button"
          onClick={runJobsNow}
          disabled={jobRunning}
          className="bg-[#103C32] text-white text-sm px-4 py-2.5 min-h-[44px] rounded-full shrink-0"
        >
          {jobRunning ? 'Running jobs…' : 'Run jobs now'}
        </Button>
      </div>

      {jobResult && <div role="status" className="p-3 rounded-xl bg-[#EAF6F0] border border-[#C8DDD0] text-xs text-[#103C32]">{jobResult}</div>}

      {error && <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">{error}</div>}
      {actionMsg && <div role="status" className="p-3 rounded-xl bg-[#EAF6F0] border border-[#C8DDD0] text-xs text-[#103C32]">{actionMsg}</div>}

      <Card className="p-5 space-y-3">
        <h2 className="text-base font-semibold text-[#103C32]">Officer applications</h2>
        {requests.length === 0 ? (
          <p className="text-xs text-[#5B7066]">No officer applications yet.</p>
        ) : (
          <ul className="divide-y divide-[#EEF3EF]">
            {requests.map((r) => {
              const displayApplicant = r.applicantName
                ? `${r.applicantName}${r.applicantEmail ? ` (${r.applicantEmail})` : ''}`
                : r.applicantEmail || 'Unnamed applicant';
              const submittedLabel = r.submittedAt
                ? new Date(r.submittedAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })
                : 'Date unavailable';
              const canApprove = Boolean(reviewedCards[r.id] && confirmedCards[r.id]);
              return (
                <li key={r.id} className="py-3.5 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-[#103C32] text-sm">{displayApplicant}</div>
                      <div className="text-[#5B7066]">
                        {r.departmentName || 'Department unavailable'}
                        {r.jurisdiction ? ` · ${r.jurisdiction}` : ''}
                        {` · Submitted ${submittedLabel}`}
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#EFF5F1] text-[#103C32] font-semibold capitalize">
                      {r.status}
                    </span>
                  </div>
                  {r.reason && <div className="text-[#4A5F55]">Note: {r.reason}</div>}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => viewCard(r)}
                      className="text-xs px-3 py-1.5 min-h-[36px] rounded-full"
                    >
                      {r.objectKey === null ? 'Card unavailable' : 'View card'}
                    </Button>
                    <input
                      type="text"
                      placeholder="Decision reason (required for reject/suspend)"
                      value={reasons[r.id] || ''}
                      onChange={(e) => setReasons((prev) => ({ ...prev, [r.id]: e.target.value }))}
                      className="flex-1 min-w-[200px] px-2.5 py-1.5 min-h-[36px] rounded-lg border border-[#D5E1DA] bg-white text-xs"
                      aria-label="Decision reason"
                    />
                    {r.status === 'pending' && (
                      <>
                        <Button
                          type="button"
                          onClick={() => decide(r, 'approved')}
                          disabled={!canApprove}
                          title={!canApprove ? 'Review the department ID card and confirm verification first' : undefined}
                          className="bg-[#103C32] text-white text-xs px-3 py-1.5 min-h-[36px] rounded-full disabled:opacity-50"
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => decide(r, 'rejected')}
                          className="text-xs px-3 py-1.5 min-h-[36px] rounded-full"
                        >
                          Reject
                        </Button>
                      </>
                    )}
                    {r.status === 'approved' && (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => decide(r, 'suspended')}
                        className="text-xs px-3 py-1.5 min-h-[36px] rounded-full text-rose-700"
                      >
                        Suspend
                      </Button>
                    )}
                  </div>
                  {r.status === 'pending' && (
                    <label className="inline-flex items-center gap-2 text-xs text-[#355246] pt-0.5">
                      <input
                        type="checkbox"
                        className="accent-[#103C32]"
                        disabled={!reviewedCards[r.id]}
                        checked={Boolean(confirmedCards[r.id])}
                        onChange={(e) =>
                          setConfirmedCards((prev) => ({ ...prev, [r.id]: e.target.checked }))
                        }
                      />
                      <span>
                        {reviewedCards[r.id]
                          ? 'I have reviewed this department ID card and confirm verification.'
                          : 'Click "View card" above to review the ID card before approving.'}
                      </span>
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {preview && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Department ID card preview for ${preview.label}`}
        >
          <div className="bg-white rounded-2xl border border-[#DCE7DF] w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 py-3 border-b border-[#EEF3EF] flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#103C32] truncate">
                  ID card preview — {preview.label}
                </div>
                <div className="text-xs text-[#5B7066]">Private short-lived link (expires in 2 minutes)</div>
              </div>
              <div className="flex items-center gap-2">
                {preview.url && !preview.isPdf && (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setPreview((p) => (p ? { ...p, zoom: Math.max(0.5, Number((p.zoom - 0.25).toFixed(2))) } : p))}
                      className="text-xs px-2.5 py-1 rounded-full"
                    >
                      Zoom out
                    </Button>
                    <span className="text-xs text-[#355246] tabular-nums w-12 text-center">
                      {Math.round(preview.zoom * 100)}%
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setPreview((p) => (p ? { ...p, zoom: Math.min(3, Number((p.zoom + 0.25).toFixed(2))) } : p))}
                      className="text-xs px-2.5 py-1 rounded-full"
                    >
                      Zoom in
                    </Button>
                  </>
                )}
                {preview.url && (
                  <a
                    href={preview.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-[#087C68] underline px-2"
                  >
                    Open in tab
                  </a>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setPreview(null)}
                  className="text-xs px-3 py-1 rounded-full"
                >
                  Close
                </Button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-[#F4F5F0] p-4 flex items-center justify-center min-h-[320px]">
              {preview.loading && <p className="text-sm text-[#4A5F55]">Loading secure preview…</p>}
              {!preview.loading && preview.error && (
                <div role="alert" className="max-w-md rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-800 text-center space-y-2">
                  <p className="font-semibold">Document preview unavailable</p>
                  <p>{preview.error}</p>
                </div>
              )}
              {!preview.loading && preview.url && preview.isPdf && (
                <iframe
                  src={preview.url}
                  title={`Department ID card PDF for ${preview.label}`}
                  className="w-full h-[65vh] rounded-lg border border-[#DCE7DF] bg-white"
                />
              )}
              {!preview.loading && preview.url && !preview.isPdf && (
                <img
                  src={preview.url}
                  alt={`Department ID card for ${preview.label}`}
                  style={{ transform: `scale(${preview.zoom})`, transformOrigin: 'center center' }}
                  onError={() =>
                    setPreview((p) =>
                      p
                        ? {
                            ...p,
                            url: null,
                            error: 'The temporary preview link expired or the image could not be loaded. Close and click View card again.',
                          }
                        : p
                    )
                  }
                  className="max-w-full max-h-[65vh] rounded-lg border border-[#DCE7DF] bg-white transition-transform"
                />
              )}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5 space-y-3">
          <h2 className="text-base font-semibold text-[#103C32]">Departments &amp; response targets</h2>
          <form onSubmit={createDepartment} className="space-y-2.5 text-xs">
            <div>
              <label htmlFor="dept-name" className="block font-semibold text-[#4F665B] mb-1">Department name</label>
              <input id="dept-name" required value={deptName} onChange={(e) => setDeptName(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#D5E1DA] bg-white" />
            </div>
            <div>
              <label htmlFor="dept-jur" className="block font-semibold text-[#4F665B] mb-1">Jurisdiction</label>
              <input id="dept-jur" required value={deptJurisdiction} onChange={(e) => setDeptJurisdiction(e.target.value)} placeholder="e.g. Mumbai — Ward K" className="w-full px-2.5 py-1.5 rounded-lg border border-[#D5E1DA] bg-white" />
            </div>
            <div>
              <span className="block font-semibold text-[#4F665B] mb-1">Categories</span>
              <div className="flex flex-wrap gap-2">
                {(['air', 'water', 'waste', 'noise'] as const).map((cat) => (
                  <label key={cat} className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={deptCats.includes(cat)}
                      onChange={(e) => setDeptCats((prev) => (e.target.checked ? [...prev, cat] : prev.filter((c) => c !== cat)))}
                      className="accent-[#103C32]"
                    />
                    <span className="capitalize">{cat}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="dept-mins" className="block font-semibold text-[#4F665B] mb-1">First-response target (minutes)</label>
              <input id="dept-mins" type="number" min={1} value={deptMins} onChange={(e) => setDeptMins(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#D5E1DA] bg-white" />
            </div>
            <Button type="submit" disabled={deptCats.length === 0} className="bg-[#103C32] text-white text-xs px-4 py-2 rounded-full">Add department</Button>
          </form>
          {departments.length > 0 && (
            <ul className="text-xs divide-y divide-[#EEF3EF] pt-2">
              {departments.map((d) => (
                <li key={d.id} className="py-2">
                  <span className="font-semibold text-[#103C32]">{d.name}</span> · {d.jurisdiction} · {d.categories.join(', ')}
                  {d.responseMinutes ? ` · target ${d.responseMinutes} min` : ''}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-base font-semibold text-[#103C32]">Official bulletin import</h2>
          <p className="text-xs text-[#5B7066]">
            Paste a verified PIB press release link (https://pib.gov.in/PressReleasePage.aspx?PRID=...). The server checks the official source, environment topic and publication timestamp before caching.
          </p>
          <form onSubmit={importBulletin} className="space-y-2.5 text-xs">
            <label htmlFor="bulletin-url" className="block font-semibold text-[#4F665B]">PIB release URL</label>
            <input
              id="bulletin-url"
              type="url"
              required
              value={bulletinUrl}
              onChange={(e) => setBulletinUrl(e.target.value)}
              placeholder="https://pib.gov.in/PressReleasePage.aspx?PRID=2147751&lang=2&reg=48"
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#D5E1DA] bg-white"
            />
            <Button type="submit" className="bg-[#103C32] text-white text-xs px-4 py-2 rounded-full">Verify &amp; import</Button>
          </form>
          <p className="text-xs text-[#5B7066]">
            Owner-run archive importer remains available: <code className="font-mono">node --env-file=.env.local Kit/verify-bulletin.mjs &quot;&lt;PIB URL&gt;&quot;</code>
          </p>
        </Card>
      </div>
    </div>
  );
}
