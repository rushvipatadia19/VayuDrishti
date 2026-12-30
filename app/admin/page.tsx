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
  applicantEmail?: string;
  departmentId: string;
  departmentName?: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  reason: string | null;
  submittedAt: string;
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
    try {
      const res = await api<{ signedUrl: string }>(`/api/admin/officer-requests/${encodeURIComponent(req.id)}/card`);
      window.open(res.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError((err as Error).message);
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
            {requests.map((r) => (
              <li key={r.id} className="py-3 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[#103C32]">{r.applicantEmail || r.applicantId}</span>
                    <span className="text-[#5B7066]"> · {r.departmentName || r.departmentId}</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-[#EFF5F1] text-[#103C32] font-semibold capitalize">{r.status}</span>
                </div>
                {r.reason && <div className="text-[#4A5F55]">Note: {r.reason}</div>}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Decision reason (required for reject/suspend)"
                    value={reasons[r.id] || ''}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-[#D5E1DA] bg-white text-xs"
                    aria-label="Decision reason"
                  />
                  {r.status === 'pending' && (
                    <>
                      <Button type="button" onClick={() => decide(r, 'approved')} className="bg-[#103C32] text-white text-xs px-3 py-1.5 rounded-full">Approve</Button>
                      <Button type="button" variant="secondary" onClick={() => decide(r, 'rejected')} className="text-xs px-3 py-1.5 rounded-full">Reject</Button>
                    </>
                  )}
                  {r.status === 'approved' && (
                    <Button type="button" variant="secondary" onClick={() => decide(r, 'suspended')} className="text-xs px-3 py-1.5 rounded-full text-rose-700">Suspend</Button>
                  )}
                  {r.status !== 'pending' && (
                    <Button type="button" variant="secondary" onClick={() => viewCard(r)} className="text-xs px-3 py-1.5 rounded-full">View card (2 min link)</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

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
