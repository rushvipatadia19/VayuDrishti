'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { EvidenceUploader } from '@/components/case/EvidenceUploader';

const CHECKLISTS: Record<string, string[]> = {
  air: ['Visible smoke/dust confirmed', 'Odour observed', 'Nearby combustion source checked', 'Wind direction noted', 'Sensitive receptors nearby'],
  water: ['Discharge point photographed', 'Colour/foam/sheen noted', 'Odour checked', 'Samples collected', 'Downstream use noted'],
  waste: ['Dumping site confirmed', 'Waste type noted', 'Open burning observed', 'Leachate/seepage checked', 'Cleanup area estimated'],
  noise: ['Source identified', 'Time of day noted', 'Duration measured', 'Sensitive receptors nearby', 'Zone classification checked'],
};

export default function InspectPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const { user, role, authState, loading: authLoading } = useAuth();
  const [category, setCategory] = useState('air');
  const [observedAt, setObservedAt] = useState(new Date().toISOString().slice(0, 16));
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [accuracy, setAccuracy] = useState('');
  const [gpsConsent, setGpsConsent] = useState(false);
  const [notes, setNotes] = useState('');
  const [followUpAt, setFollowUpAt] = useState('');
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [metric, setMetric] = useState('');
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState('');
  const [calibration, setCalibration] = useState('');
  const [windowLabel, setWindowLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!id || authLoading) return;
    api<{ incident?: { category: string } }>(`/api/incidents/${encodeURIComponent(id)}`)
      .then((res) => {
        if (res.incident?.category) setCategory(res.incident.category);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, [id, authLoading]);

  function useGps() {
    if (!gpsConsent) {
      setError('Confirm consent before reading device location.');
      return;
    }
    if (!navigator.geolocation) {
      setError('GPS is not available in this browser. Enter coordinates manually.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setAccuracy(String(Math.round(pos.coords.accuracy)));
        setError(null);
      },
      () => setError('Location permission denied or unavailable. Enter coordinates manually.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!id || busy) return;
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const checklist: Record<string, boolean> = {};
      for (const c of CHECKLISTS[category] || []) checklist[c] = Boolean(checks[c]);
      await api(`/api/incidents/${encodeURIComponent(id)}/inspections`, {
        method: 'POST',
        body: JSON.stringify({
          observedAt: new Date(observedAt).toISOString(),
          lat: lat ? Number(lat) : null,
          lng: lng ? Number(lng) : null,
          accuracyM: accuracy ? Number(accuracy) : null,
          checklist,
          notes: notes.trim() || null,
          followUpAt: followUpAt ? new Date(followUpAt).toISOString() : null,
          measurement:
            metric && value !== '' && unit
              ? { metric: metric.trim(), value: Number(value), unit: unit.trim(), calibration: calibration.trim() || null, samplingWindow: windowLabel.trim() || null }
              : null,
        }),
      });
      setMsg('Field inspection saved.');
      setNotes('');
      setMetric('');
      setValue('');
    } catch (err) {
      setError((err as Error).message || 'Could not save inspection.');
    } finally {
      setBusy(false);
    }
  }

  if (authLoading || !loaded) return <Skeleton className="h-72 max-w-2xl mx-auto rounded-2xl" />;
  if (!user || (role !== 'officer' && role !== 'admin')) {
    return (
      <Card className="max-w-lg mx-auto my-12 p-6 text-center space-y-3">
        <h1 className="text-lg font-semibold text-[#103C32]">Officer access required</h1>
        <Link href="/login" className="inline-block px-5 py-2 rounded-full bg-[#103C32] text-white text-sm font-semibold">Sign in</Link>
      </Card>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-[#087C68] font-semibold">Field inspection</div>
          <h1 className="text-2xl font-serif text-[#103C32]">Record a site visit</h1>
        </div>
        <Link href={`/cases/${encodeURIComponent(id || '')}`} className="text-xs font-semibold text-[#087C68] hover:underline">← Back to case</Link>
      </div>

      {error && <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">{error}</div>}
      {msg && <div role="status" className="p-3 rounded-xl bg-[#EAF6F0] border border-[#C8DDD0] text-xs text-[#103C32]">{msg}</div>}

      <Card className="p-5">
        <form onSubmit={submit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="insp-time" className="block font-semibold text-[#103C32] mb-1">Observed at *</label>
              <input id="insp-time" type="datetime-local" required value={observedAt} onChange={(e) => setObservedAt(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-[#D5E1DA]" />
            </div>
            <div>
              <label htmlFor="insp-followup" className="block font-semibold text-[#103C32] mb-1">Next visit (optional)</label>
              <input id="insp-followup" type="datetime-local" value={followUpAt} onChange={(e) => setFollowUpAt(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-[#D5E1DA]" />
            </div>
          </div>

          <fieldset className="rounded-xl border border-[#E3EBE5] p-3 space-y-2">
            <legend className="text-xs font-semibold text-[#103C32] px-1">Optional GPS (private to staff)</legend>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={gpsConsent} onChange={(e) => setGpsConsent(e.target.checked)} className="accent-[#103C32]" />
              <span>I consent to read this device&apos;s location for this inspection record.</span>
            </label>
            <button type="button" onClick={useGps} className="px-3 py-1.5 rounded-full border border-[#D5E1DA] font-semibold">Use current location</button>
            <div className="grid grid-cols-3 gap-2">
              <input aria-label="Latitude" placeholder="Latitude" value={lat} onChange={(e) => setLat(e.target.value)} className="px-2 py-1.5 rounded-lg border border-[#D5E1DA]" />
              <input aria-label="Longitude" placeholder="Longitude" value={lng} onChange={(e) => setLng(e.target.value)} className="px-2 py-1.5 rounded-lg border border-[#D5E1DA]" />
              <input aria-label="Accuracy in metres" placeholder="Accuracy (m)" value={accuracy} onChange={(e) => setAccuracy(e.target.value)} className="px-2 py-1.5 rounded-lg border border-[#D5E1DA]" />
            </div>
          </fieldset>

          <fieldset className="rounded-xl border border-[#E3EBE5] p-3">
            <legend className="text-xs font-semibold text-[#103C32] px-1 capitalize">{category} checklist</legend>
            <div className="space-y-1.5">
              {(CHECKLISTS[category] || CHECKLISTS.air).map((c) => (
                <label key={c} className="flex items-center gap-2">
                  <input type="checkbox" checked={Boolean(checks[c])} onChange={(e) => setChecks((prev) => ({ ...prev, [c]: e.target.checked }))} className="accent-[#103C32]" />
                  <span>{c}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="insp-notes" className="block font-semibold text-[#103C32] mb-1">Internal notes (staff only)</label>
            <textarea id="insp-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-[#D5E1DA]" />
          </div>

          <fieldset className="rounded-xl border border-[#E3EBE5] p-3 grid grid-cols-2 sm:grid-cols-5 gap-2">
            <legend className="text-xs font-semibold text-[#103C32] px-1">Optional instrument measurement (field-verified)</legend>
            <input aria-label="Metric" placeholder="Metric (PM2.5, dB…)" value={metric} onChange={(e) => setMetric(e.target.value)} className="px-2 py-1.5 rounded-lg border border-[#D5E1DA]" />
            <input aria-label="Value" placeholder="Value" value={value} onChange={(e) => setValue(e.target.value)} className="px-2 py-1.5 rounded-lg border border-[#D5E1DA]" />
            <input aria-label="Unit" placeholder="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} className="px-2 py-1.5 rounded-lg border border-[#D5E1DA]" />
            <input aria-label="Calibration" placeholder="Instrument / calibration" value={calibration} onChange={(e) => setCalibration(e.target.value)} className="px-2 py-1.5 rounded-lg border border-[#D5E1DA]" />
            <input aria-label="Sampling window" placeholder="Sampling window" value={windowLabel} onChange={(e) => setWindowLabel(e.target.value)} className="px-2 py-1.5 rounded-lg border border-[#D5E1DA]" />
          </fieldset>

          <Button type="submit" disabled={busy} className="bg-[#103C32] text-white text-xs px-4 py-2.5 rounded-full">
            {busy ? 'Saving…' : 'Save inspection'}
          </Button>
        </form>
      </Card>

      <Card className="p-5 space-y-2">
        <div className="text-xs font-semibold text-[#103C32]">Private inspection photos</div>
        <p className="text-[11px] text-[#5B7066]">Photos are stored privately with metadata stripped and linked to this case.</p>
        {id && <EvidenceUploader incidentId={id} purpose="inspection" label="Upload inspection photo" />}
      </Card>
    </div>
  );
}
