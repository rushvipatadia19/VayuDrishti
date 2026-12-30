'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/AuthContext';
import { api } from '@/lib/api';
import { OFFICER_APPLICATION_LOGIN, OFFICER_APPLICATION_SIGNUP } from '@/lib/officerOnboarding';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';

interface Department {
  id: string;
  name: string;
  jurisdiction: string;
  categories: string[];
}

interface MyRequest {
  id: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  reason: string | null;
  submittedAt: string;
  departmentId: string;
}

export default function ApplyOfficerPage() {
  const { user, loading: authLoading, role, authState, isDemoSession, refreshRole } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [request, setRequest] = useState<MyRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [departmentId, setDepartmentId] = useState('');
  const [workEmail, setWorkEmail] = useState('');
  const [jurisdiction, setJurisdiction] = useState('');
  const [consent, setConsent] = useState(false);
  const [card, setCard] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    api<{ departments: Department[]; request: MyRequest | null }>('/api/officer/apply')
      .then((res) => {
        setDepartments(res.departments || []);
        setRequest(res.request || null);
        if (res.departments?.[0] && !departmentId) setDepartmentId(res.departments[0].id);
      })
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (authLoading || authState === 'checking') return;
    if (user && authState === 'verified' && !isDemoSession && role === 'resident') load();
    else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user?.id, authState, isDemoSession, role]);

  // Auto-refresh verified role & status when an application is pending review
  useEffect(() => {
    if (!user || isDemoSession || request?.status !== 'pending') return;
    const sync = () => {
      refreshRole().catch(() => null);
      api<{ departments: Department[]; request: MyRequest | null }>('/api/officer/apply')
        .then((res) => {
          setDepartments(res.departments || []);
          setRequest(res.request || null);
        })
        .catch(() => null);
    };
    const timer = window.setInterval(sync, 30_000);
    window.addEventListener('focus', sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', sync);
    };
  }, [user, isDemoSession, request?.status, refreshRole]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setMessage(null);
    if (!departmentId) return setError('Select a department.');
    if (!card) return setError('Upload your department ID card.');
    if (!consent) return setError('Please confirm consent for card verification.');
    if (card.size > 4 * 1024 * 1024) return setError('Choose an ID card of 4 MB or smaller for upload.');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('departmentId', departmentId);
      fd.append('workEmail', workEmail.trim());
      fd.append('jurisdiction', jurisdiction.trim());
      fd.append('consent', 'true');
      fd.append('card', card);
      await api('/api/officer/apply', { method: 'POST', body: fd });
      setMessage('Application submitted. An administrator will verify your department card. You keep resident rights until approval.');
      await refreshRole();
      load();
    } catch (err) {
      setError((err as Error).message || 'Could not submit application.');
    } finally {
      setSubmitting(false);
    }
  }

  if (authLoading || authState === 'checking' || loading) {
    return <Skeleton className="h-72 max-w-2xl mx-auto rounded-2xl" />;
  }

  if (!user) {
    return (
      <Card className="max-w-lg mx-auto my-12 p-6 text-center space-y-3">
        <h1 className="text-xl font-semibold text-[#103C32]">Apply as an officer</h1>
        <p className="text-sm text-[#5B7066]">Create an applicant account or sign in with your existing account. You can submit your department ID for admin review after signing in.</p>
        <div className="flex flex-wrap gap-3 justify-center">
          <Link href={OFFICER_APPLICATION_SIGNUP} className="inline-block px-5 py-2.5 min-h-[44px] rounded-full bg-[#103C32] text-white text-sm font-semibold">Create applicant account</Link>
          <Link href={OFFICER_APPLICATION_LOGIN} className="inline-block px-5 py-2.5 min-h-[44px] rounded-full border border-[#103C32] text-sm font-semibold">Sign in and continue</Link>
        </div>
      </Card>
    );
  }

  if (isDemoSession || authState !== 'verified' || role === 'admin') {
    return (
      <Card className="max-w-lg mx-auto my-12 p-6 space-y-3 text-center">
        <h1 className="text-xl font-semibold text-[#103C32]">{role === 'admin' ? 'Administrator account' : isDemoSession ? 'Sample account' : 'Account verification incomplete'}</h1>
        <p className="text-sm text-[#5B7066]">Officer applications require a separate, verified resident account.</p>
        <Link href={role === 'admin' ? '/admin' : '/login'} className="inline-block px-5 py-2.5 rounded-full border border-[#103C32] text-sm font-semibold">Open {role === 'admin' ? 'admin portal' : 'account'}</Link>
      </Card>
    );
  }

  if (role === 'officer') {
    return (
      <Card className="max-w-lg mx-auto my-12 p-6 space-y-3 text-center">
        <h1 className="text-xl font-semibold text-[#103C32]">You are a verified officer</h1>
        <p className="text-sm text-[#5B7066]">Your account already has officer access.</p>
        <Link href="/overview" className="inline-block px-5 py-2 rounded-full bg-[#103C32] text-white text-sm font-semibold">Open overview</Link>
      </Card>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div>
        <div className="text-xs uppercase tracking-[0.16em] text-[#087C68] font-semibold">Officer verification</div>
        <h1 className="text-2xl font-serif text-[#103C32]">Apply as an officer</h1>
        <p className="text-sm text-[#5B7066]">
          Submit your department, work email, declared jurisdiction and department ID card. Cards are stored privately and reviewed manually by an administrator. Do not upload Aadhaar or other personal identity documents.
        </p>
      </div>

      {request && (
        <Card className="p-4 space-y-1">
          <div className="text-xs font-semibold uppercase text-[#087C68]">Current application status</div>
          <div className="text-lg font-semibold text-[#103C32] capitalize">{request.status}</div>
          {request.reason && <div className="text-xs text-[#4A5F55]">Reviewer note: {request.reason}</div>}
          {request.status === 'pending' && <div className="text-xs text-[#5B7066]">You keep resident rights while the application is reviewed.</div>}
          {request.status === 'suspended' && <div className="text-xs text-rose-700">Suspended accounts cannot resubmit. Contact an administrator.</div>}
          {request.status === 'rejected' && <div className="text-xs text-[#5B7066]">You may submit a new application after review.</div>}
        </Card>
      )}

      {(!request || request.status === 'rejected') && (
        <Card className="p-5">
          {error && <div role="alert" className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">{error}</div>}
          {message && <div role="status" className="mb-4 p-3 rounded-xl bg-[#EAF6F0] border border-[#C8DDD0] text-xs text-[#103C32]">{message}</div>}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="apply-dept" className="block text-xs font-semibold text-[#103C32] mb-1">Department *</label>
              <select id="apply-dept" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} required className="w-full px-3 py-2 text-sm rounded-xl border border-[#D5E1DA] bg-white">
                <option value="">Select a department…</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} — {d.jurisdiction}</option>
                ))}
              </select>
              {departments.length === 0 && <p className="text-xs text-amber-800 mt-1">No departments are configured yet. Ask your administrator to add one in Admin.</p>}
            </div>
            <div>
              <label htmlFor="apply-email" className="block text-xs font-semibold text-[#103C32] mb-1">Work email *</label>
              <input id="apply-email" type="email" required value={workEmail} onChange={(e) => setWorkEmail(e.target.value)} className="w-full px-3 py-2 text-sm rounded-xl border border-[#D5E1DA] bg-white" />
            </div>
            <div>
              <label htmlFor="apply-jurisdiction" className="block text-xs font-semibold text-[#103C32] mb-1">Declared jurisdiction *</label>
              <input id="apply-jurisdiction" type="text" required value={jurisdiction} onChange={(e) => setJurisdiction(e.target.value)} placeholder="Ward, city or district" className="w-full px-3 py-2 text-sm rounded-xl border border-[#D5E1DA] bg-white" />
            </div>
            <div>
              <label htmlFor="apply-card" className="block text-xs font-semibold text-[#103C32] mb-1">Department ID card (JPEG, PNG, WebP, PDF · max 4 MB) *</label>
              <input id="apply-card" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required onChange={(e) => setCard(e.target.files?.[0] ?? null)} className="w-full text-xs" />
              <p className="text-xs text-[#5B7066] mt-1">Card metadata is stripped before private storage. Use a dummy card when testing.</p>
            </div>
            <label className="flex items-start gap-2 text-xs text-[#103C32]">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-[#103C32]" />
              <span>I consent to admin verification of this department card. I understand cards are deleted after the configured retention period.</span>
            </label>
            <Button type="submit" disabled={submitting || departments.length === 0} className="bg-[#103C32] text-white text-sm px-5 py-2.5 rounded-full">
              {submitting ? 'Submitting…' : 'Submit application'}
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
