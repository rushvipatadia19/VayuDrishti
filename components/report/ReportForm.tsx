'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Incident, IncidentCategory, Pollutant, StationSummary } from '@/lib/types';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { PhotoUpload } from './PhotoUpload';
import { LocationSearch } from './LocationSearch';
import { VoiceInput } from './VoiceInput';
import { uploadEvidenceFile } from '@/lib/uploadClient';
import { saveDraft, loadDraft, clearDraft } from '@/lib/offline/drafts';
import type { GeocodeResult } from '@/app/api/geocode/route';

interface ReportFormProps {
  stations?: StationSummary[];
}

const CATEGORIES: { id: IncidentCategory; label: string; hint: string; observations: string[] }[] = [
  {
    id: 'air',
    label: 'Air quality',
    hint: 'Smoke, dust, haze, odour',
    observations: ['Smoke', 'Construction dust', 'Unusual smell', 'Poor visibility', 'Vehicle exhaust', 'Unsure / Other'],
  },
  {
    id: 'waste',
    label: 'Waste & Land',
    hint: 'Dumping or open burning',
    observations: ['Open dumping', 'Construction debris', 'Open burning', 'Smouldering waste', 'Leachate / seepage', 'Other'],
  },
  {
    id: 'noise',
    label: 'Noise',
    hint: 'Loud machinery or late-night',
    observations: ['Late-night construction', 'Industrial machinery', 'Traffic / horn cluster', 'Loudspeaker', 'Other'],
  },
  {
    id: 'water',
    label: 'Water',
    hint: 'Colour, foam, sheen, odour',
    observations: ['Discoloured discharge', 'Surface foam', 'Oily sheen', 'Strong odour', 'Dead fish sighting', 'Other'],
  },
];

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function ReportForm({ stations: initialStations }: ReportFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, accessToken, isDemoSession } = useAuth();

  const preselectedStationId = searchParams.get('stationId') || '';

  const [stations, setStations] = useState<StationSummary[]>(initialStations || []);
  const [category, setCategory] = useState<IncidentCategory>('air');
  const [selectedObs, setSelectedObs] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [titleEdited, setTitleEdited] = useState(false);
  const [description, setDescription] = useState('');
  const [observedAt, setObservedAt] = useState('');
  const [locationName, setLocationName] = useState('');
  const [selectedCoords, setSelectedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [stationId, setStationId] = useState<string>(preselectedStationId);
  const [stationDistanceKm, setStationDistanceKm] = useState<number | null>(null);

  // Optional measurement fields hidden behind "I have a measurement"
  const [hasMeasurement, setHasMeasurement] = useState(false);
  const [pollutant, setPollutant] = useState<Pollutant | ''>('');
  const [reportedValue, setReportedValue] = useState<string>('');
  const [measurementUnit, setMeasurementUnit] = useState<string>('');
  const [measurementSource, setMeasurementSource] = useState<string>('');
  const [averagingPeriod, setAveragingPeriod] = useState<string>('');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [retryingUpload, setRetryingUpload] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [assistBusy, setAssistBusy] = useState(false);
  const [similarBusy, setSimilarBusy] = useState(false);
  const [similar, setSimilar] = useState<{ id: string; title: string; status: string; kind: string; metres: number; hours: number }[] | null>(null);
  const [assist, setAssist] = useState<{
    unavailable?: boolean;
    reason?: string;
    visibleIndicators?: string[];
    proposedCategory?: IncidentCategory | null;
    imageQuality?: { ok: boolean; issues: string[] };
    uncertainObservations?: string[];
    reasons?: string[];
  } | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [submissionId, setSubmissionId] = useState<string>(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `sub-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  const draftRestoredRef = useRef(false);
  const draftScope = user?.id ? `user:${user.id}` : 'guest';
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    id: string;
    claimToken?: string;
    uploadWarning?: string | null;
  } | null>(null);

  useEffect(() => {
    if (stations.length > 0) return;
    fetch('/api/stations')
      .then((res) => res.json())
      .then((json) => {
        if (json?.success && Array.isArray(json.data)) {
          setStations(json.data);
          if (preselectedStationId) {
            const match = json.data.find((s: StationSummary) => s.id === preselectedStationId);
            if (match && !locationName) {
              setLocationName(`${match.city}, ${match.state}`);
              setSelectedCoords({ lat: match.lat, lng: match.lng });
              setStationId(match.id);
              setStationDistanceKm(0);
            }
          }
        }
      })
      .catch(() => null);
  }, [stations.length, preselectedStationId, locationName]);

  // Service worker for public shell offline cache + online/offline awareness
  useEffect(() => {
    setIsOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => null);
    }
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Restore a user-scoped local draft once
  useEffect(() => {
    if (draftRestoredRef.current) return;
    draftRestoredRef.current = true;
    const draft = loadDraft(draftScope);
    if (!draft) return;
    if (draft.category === 'air' || draft.category === 'waste' || draft.category === 'noise' || draft.category === 'water') setCategory(draft.category);
    if (draft.title) { setTitle(draft.title); setTitleEdited(true); }
    if (draft.description) setDescription(draft.description);
    if (draft.observedAt) setObservedAt(draft.observedAt);
    if (draft.locationName) setLocationName(draft.locationName);
    if (draft.lat !== null && draft.lng !== null) setSelectedCoords({ lat: draft.lat, lng: draft.lng });
    if (Array.isArray(draft.observationTypes)) setSelectedObs(draft.observationTypes);
    setDraftSavedAt(draft.savedAt);
  }, [draftScope]);

  // Save draft locally (no credentials or file bytes) so a reload/offline trip does not lose the report
  useEffect(() => {
    if (receipt || submitting) return;
    if (!title.trim() && !description.trim() && !locationName.trim() && selectedObs.length === 0) return;
    const now = new Date().toISOString();
    saveDraft(draftScope, {
      category,
      title,
      description,
      observedAt,
      locationName,
      lat: selectedCoords?.lat ?? null,
      lng: selectedCoords?.lng ?? null,
      observationTypes: selectedObs,
      savedAt: now,
    });
    setDraftSavedAt(now);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, title, description, observedAt, locationName, selectedCoords, selectedObs, receipt, submitting, draftScope]);

  async function runPhotoAssist() {
    if (!selectedFile || assistBusy) return;
    setAssistBusy(true);
    setAssist(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      const res = await api<typeof assist>('/api/ai/image-assist', { method: 'POST', body: fd });
      setAssist(res);
    } catch (err) {
      setAssist({ unavailable: true, reason: (err as Error).message || 'Photo assistance unavailable.' });
    } finally {
      setAssistBusy(false);
    }
  }

  async function checkNearby() {
    if (!selectedCoords || similarBusy) return;
    setSimilarBusy(true);
    try {
      const res = await api<{ suggestions: { id: string; title: string; status: string; kind: string; metres: number; hours: number }[] }>('/api/incidents/similar', {
        method: 'POST',
        body: JSON.stringify({
          category,
          observedAt: observedAt ? new Date(observedAt).toISOString() : new Date().toISOString(),
          lat: selectedCoords.lat,
          lng: selectedCoords.lng,
          observationTypes: selectedObs,
          description,
        }),
      });
      setSimilar(res.suggestions || []);
    } catch {
      setSimilar([]);
    } finally {
      setSimilarBusy(false);
    }
  }

  const activeCategoryMeta = CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];

  function handleCategoryChange(next: IncidentCategory) {
    setCategory(next);
    setSelectedObs([]);
    setPollutant('');
    setReportedValue('');
    setMeasurementUnit(next === 'noise' ? 'dB(A)' : next === 'water' ? 'NTU' : '');
    setAveragingPeriod('');
    if (next !== 'air') {
      setHasMeasurement(false);
    }
  }

  function toggleObservation(obs: string) {
    setSelectedObs((prev) => {
      const next = prev.includes(obs) ? prev.filter((x) => x !== obs) : [...prev, obs];
      if (!titleEdited && next.length > 0) {
        setTitle(`${next[0]} concern${locationName ? ` near ${locationName.split(',')[0]}` : ''}`.slice(0, 120));
      }
      return next;
    });
  }

  function handleLocationTextChange(text: string) {
    setLocationName(text);
    // Clear stale coordinates & station linkage whenever text is manually edited/cleared
    setSelectedCoords(null);
    setStationId('');
    setStationDistanceKm(null);
  }

  function handleLocationSelected(geo: GeocodeResult) {
    setLocationName(geo.formatted);
    setSelectedCoords({ lat: geo.lat, lng: geo.lng });

    if (stations.length > 0) {
      let nearest = stations[0];
      let minKm = haversineKm(geo.lat, geo.lng, nearest.lat, nearest.lng);
      for (const s of stations.slice(1)) {
        const km = haversineKm(geo.lat, geo.lng, s.lat, s.lng);
        if (km < minKm) {
          minKm = km;
          nearest = s;
        }
      }
      setStationId(nearest.id);
      setStationDistanceKm(+minKm.toFixed(1));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const finalTitle =
      title.trim() ||
      (selectedObs.length > 0 ? `${selectedObs[0]} observation` : `${activeCategoryMeta.label} concern`);

    if (finalTitle.length < 3) {
      setError('Please enter a short headline describing what you noticed.');
      return;
    }
    if (!locationName.trim()) {
      setError('Please enter or select the location where you noticed this concern.');
      return;
    }

    let numericVal: number | null = null;
    if (hasMeasurement && reportedValue.trim() !== '') {
      const parsedNum = Number(reportedValue);
      if (!Number.isFinite(parsedNum) || parsedNum < 0) {
        setError('Measurement value must be a non-negative number (or leave blank).');
        return;
      }
      numericVal = parsedNum;
      if (category === 'air' && !pollutant) {
        setError('Please choose whether your air measurement is PM2.5 or PM10.');
        return;
      }
    }

    setSubmitting(true);

    try {
      const created = await api<Incident & { claimToken?: string }>('/api/incidents', {
        method: 'POST',
        body: JSON.stringify({
          category,
          title: finalTitle,
          description: description.trim() || undefined,
          observationTypes: selectedObs.length > 0 ? selectedObs : undefined,
          observedAt: observedAt ? new Date(observedAt).toISOString() : null,
          pollutant: category === 'air' && pollutant ? pollutant : null,
          reportedValue: numericVal,
          measurementUnit: category !== 'air' && measurementUnit ? measurementUnit : category === 'air' && numericVal !== null ? 'µg/m³' : null,
          measurementSource: hasMeasurement && measurementSource ? measurementSource.trim() : null,
          averagingPeriod: hasMeasurement && averagingPeriod ? averagingPeriod.trim() : null,
          stationId: stationId || null,
          locationName: locationName.trim(),
          lat: selectedCoords?.lat ?? null,
          lng: selectedCoords?.lng ?? null,
          submissionId,
        }),
      });

      if (!created?.id) {
        throw new Error('Server did not return a valid case ID.');
      }

      // Attach private photo AFTER case creation with staged validation
      let uploadWarning: string | null = null;
      if (selectedFile) {
        if (isDemoSession) {
          uploadWarning = 'Local preview only: demo photos are not uploaded to real storage.';
        } else if (!user || !accessToken) {
          uploadWarning =
            'Photo saved as pending on this device. Sign in and claim this report to upload it privately.';
        } else {
          try {
            await uploadEvidenceFile(selectedFile, created.id, 'report');
          } catch (uploadErr) {
            uploadWarning = `Report saved, but photo upload failed: ${(uploadErr as Error).message}`;
          }
        }
      }

      clearDraft(draftScope);
      setDraftSavedAt(null);
      setSubmissionId(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `sub-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      setReceipt({ id: created.id, claimToken: created.claimToken, uploadWarning });

      if (user && !uploadWarning) {
        router.push(`/cases/${encodeURIComponent(created.id)}`);
      }
    } catch (err) {
      setError((err as Error).message || 'Submission failed. Please check your connection and retry.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetryUpload() {
    if (!receipt || !selectedFile || retryingUpload || !user || isDemoSession) return;
    setRetryingUpload(true);
    try {
      await uploadEvidenceFile(selectedFile, receipt.id, 'report');
      setSelectedFile(null);
      setReceipt({ ...receipt, uploadWarning: null });
    } catch (uploadErr) {
      setReceipt({
        ...receipt,
        uploadWarning: `Photo upload failed: ${(uploadErr as Error).message}`,
      });
    } finally {
      setRetryingUpload(false);
    }
  }

  if (receipt) {
    return (
      <Card className="p-6 sm:p-8 bg-white border-[#CBE1D4] shadow-sm max-w-2xl mx-auto rounded-xl space-y-4">
        <div className="inline-flex items-center px-3 py-1 rounded-full bg-[#D8F3E5] text-[#103C32] text-xs font-semibold">
          Report submitted
        </div>
        <h2 className="text-2xl font-semibold tracking-tight text-[#103C32]">
          Reference ID: <span className="font-mono text-lg">{receipt.id}</span>
        </h2>
        <p className="text-sm text-[#4F665B]">
          Save this reference ID to track public progress updates.
          {user ? ' You can open the full case record below.' : ' Sign in later and use your claim token below to link this report to My reports.'}
        </p>
        {receipt.claimToken && (
          <div className="p-3 rounded-xl bg-[#F4F8F5] border border-[#C8DDD0] text-xs space-y-1.5">
            <div className="font-semibold text-[#103C32]">One-time claim token (expires in 7 days)</div>
            <div className="font-mono text-[12px] break-all text-[#355246]">{receipt.claimToken}</div>
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(receipt.claimToken || '').catch(() => null)}
              className="underline font-semibold text-[#087C68]"
            >
              Copy claim token
            </button>
          </div>
        )}
        {receipt.uploadWarning && (
          <div role="alert" className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <span>{receipt.uploadWarning}</span>
            {selectedFile && user && !isDemoSession && (
              <button
                type="button"
                disabled={retryingUpload}
                onClick={handleRetryUpload}
                className="font-semibold underline shrink-0"
              >
                {retryingUpload ? 'Retrying…' : 'Retry photo upload'}
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href={`/cases/${encodeURIComponent(receipt.id)}`}
            className="px-5 py-2.5 rounded-full bg-[#103C32] text-white text-sm font-semibold hover:bg-[#0c2f27] transition"
          >
            Open case record
          </Link>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              void navigator.clipboard?.writeText(receipt.id).catch(() => null);
            }}
          >
            Copy reference ID
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setReceipt(null);
              setTitle('');
              setTitleEdited(false);
              setDescription('');
              setSelectedObs([]);
              setReportedValue('');
              setSelectedFile(null);
            }}
          >
            Submit another report
          </Button>
        </div>
      </Card>
    );
  }

  const nearestStation = stations.find((s) => s.id === stationId) || null;

  return (
    <Card className="p-6 md:p-8 bg-white border-[#DCE7DF] shadow-sm max-w-2xl mx-auto rounded-2xl text-[#103C32]">
      <div className="mb-6 border-b border-[#E9EFEA] pb-4">
        <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#087C68] mb-1">
          Observation-first intake
        </div>
        <h2 className="text-2xl font-serif font-normal text-[#103C32]">
          What did you notice?
        </h2>
        <p className="text-xs text-[#5B7066] mt-1">
          No technical reading is required to submit a concern. Every report is stored for human review and never triggers an automatic legal ruling.
        </p>
      </div>

      {!isOnline && (
        <div role="status" className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          You are offline. Your draft is saved on this device. Reconnect and press Submit Report to send it; the same operation ID prevents duplicate reports.
        </div>
      )}
      {draftSavedAt && isOnline && (
        <div className="mb-4 text-[11px] text-[#6B8076] flex items-center justify-between gap-2">
          <span>Draft saved locally on this device at {new Date(draftSavedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}.</span>
          <button type="button" onClick={() => { clearDraft(draftScope); setDraftSavedAt(null); }} className="underline font-semibold text-[#087C68]">Clear draft</button>
        </div>
      )}
      {error && (
        <div role="alert" className="mb-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
          {error} Your draft is kept locally so you can retry without retyping.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Step 1: Environmental domain */}
        <div>
          <span className="block text-xs font-semibold text-[#103C32] uppercase tracking-wider mb-2">
            1. Category *
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {CATEGORIES.map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleCategoryChange(c.id)}
                  aria-pressed={active}
                  className={`p-3 rounded-xl border text-left transition ${
                    active
                      ? 'bg-[#103C32] text-white border-[#103C32]'
                      : 'bg-[#F7FAF8] text-[#103C32] border-[#DCE7DF] hover:bg-[#EDF5F0]'
                  }`}
                >
                  <div className="text-xs font-semibold">{c.label}</div>
                  <div className={`text-[11px] mt-0.5 ${active ? 'text-[#B0EFD1]' : 'text-[#5B7066]'}`}>
                    {c.hint}
                  </div>
                </button>
              );
            })}
          </div>
          {category !== 'air' && (
            <p className="text-[11px] text-[#5B7066] mt-2 bg-[#F6F8F5] px-3 py-2 rounded-lg border border-[#E3EBE5]">
              {category === 'waste' && 'Waste & Land reports are queued for field verification (no PM thresholds or soil sensing implied).'}
              {category === 'noise' && 'Noise complaints are queued for field verification against zone- and period-specific rules.'}
              {category === 'water' && 'Water complaints are queued for field verification and sampling — PM air limits are never applied.'}
            </p>
          )}
        </div>

        {/* Step 2: Observation chips */}
        <div>
          <span className="block text-xs font-semibold text-[#103C32] uppercase tracking-wider mb-2">
            2. Observations (select any that apply)
          </span>
          <div className="flex flex-wrap gap-2">
            {activeCategoryMeta.observations.map((obs) => {
              const on = selectedObs.includes(obs);
              return (
                <button
                  key={obs}
                  type="button"
                  onClick={() => toggleObservation(obs)}
                  aria-pressed={on}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                    on
                      ? 'bg-[#B0EFD1] text-[#103C32] border-[#087C68]/50 font-semibold'
                      : 'bg-white text-[#4F665B] border-[#D5E1DA] hover:bg-[#F3F8F5]'
                  }`}
                >
                  {obs}
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 3: Location */}
        <div>
          <label htmlFor="report-location-search" className="block text-xs font-semibold text-[#103C32] uppercase tracking-wider mb-1.5">
            3. Location *
          </label>
          <LocationSearch
            value={locationName}
            onTextChange={handleLocationTextChange}
            onSelect={handleLocationSelected}
            onClear={() => handleLocationTextChange('')}
            selectedCoords={selectedCoords}
          />
          {user && !isDemoSession && selectedCoords && (
            <div className="mt-2 text-xs">
              <button type="button" onClick={checkNearby} disabled={similarBusy} className="px-3 py-1.5 rounded-full border border-[#D5E1DA] font-semibold text-[#103C32] hover:bg-[#F3F8F5] disabled:opacity-50">
                {similarBusy ? 'Checking nearby reports…' : 'Check for a nearby duplicate or repeat report'}
              </button>
              {similar && (
                <div role="status" className="mt-2 rounded-xl bg-[#F7FAF8] border border-[#E3EBE5] p-3 space-y-1.5">
                  {similar.length === 0 ? (
                    <div className="text-[#5B7066]">No similar open or recent report was found within the matching rules. You can still submit.</div>
                  ) : (
                    <>
                      <div className="text-[#5B7066]">Possible match — review before submitting so you do not create a duplicate. You can still submit a separate report.</div>
                      {similar.map((s) => (
                        <div key={s.id} className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#103C32]">{s.title}</span>
                          <span className="text-[#5B7066]">{s.kind} · about {s.metres} m away · {s.status.replace('_', ' ')}</span>
                          <Link href={`/cases/${encodeURIComponent(s.id)}`} className="underline font-semibold text-[#087C68]">Open case</Link>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          {nearestStation && category === 'air' && (
            <p className="text-[11px] text-[#5B7066] mt-1.5">
              Nearby baseline context: <strong>{nearestStation.name}</strong> ({nearestStation.city}, {nearestStation.state}
              {stationDistanceKm !== null ? ` · ~${stationDistanceKm} km away` : ''}) · Historical 2015–2020 station data only (not live at your exact spot).
            </p>
          )}
        </div>

        {/* Step 4: Headline & details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="report-title" className="block text-xs font-semibold text-[#103C32] uppercase tracking-wider mb-1.5">
              Short headline *
            </label>
            <input
              id="report-title"
              type="text"
              required
              maxLength={140}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleEdited(true);
              }}
              placeholder={
                category === 'air'
                  ? 'e.g. Heavy construction dust along main road'
                  : category === 'waste'
                  ? 'e.g. Uncollected debris dumped near drain'
                  : category === 'noise'
                  ? 'e.g. Late-night machinery noise'
                  : 'e.g. Foaming discharge near lake edge'
              }
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#103C32]/20 focus:border-[#103C32]"
            />
          </div>

          <div>
            <label htmlFor="report-observed-at" className="block text-xs font-semibold text-[#103C32] uppercase tracking-wider mb-1.5">
              When did you notice it? (optional)
            </label>
            <input
              id="report-observed-at"
              type="datetime-local"
              value={observedAt}
              onChange={(e) => setObservedAt(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#103C32]/20 focus:border-[#103C32]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="report-description" className="block text-xs font-semibold text-[#103C32] uppercase tracking-wider mb-1.5">
            Details for reviewers (optional)
          </label>
          <textarea
            id="report-description"
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what you saw, duration, smell, colour, wind direction, or landmarks..."
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#103C32]/20 focus:border-[#103C32]"
          />
          <div className="mt-2">
            <VoiceInput onTranscript={(text) => setDescription(text.slice(0, 2000))} />
          </div>
        </div>

        {/* Optional collapsible measurement fields */}
        <div className="rounded-xl border border-[#DCE7DF] bg-[#F7FAF8] p-4 space-y-3">
          <button
            type="button"
            onClick={() => setHasMeasurement((v) => !v)}
            aria-expanded={hasMeasurement}
            className="w-full flex items-center justify-between text-left text-xs font-semibold text-[#103C32]"
          >
            <span>I have a measurement (optional)</span>
            <span className="text-[#087C68]">{hasMeasurement ? 'Hide −' : 'Add +'}</span>
          </button>

          {hasMeasurement && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#DCE7DF]">
              {category === 'air' ? (
                <div>
                  <label htmlFor="report-pollutant" className="block text-[11px] font-semibold text-[#4F665B] mb-1">
                    Pollutant
                  </label>
                  <select
                    id="report-pollutant"
                    value={pollutant}
                    onChange={(e) => setPollutant(e.target.value as Pollutant | '')}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white text-stone-900"
                  >
                    <option value="">Choose pollutant…</option>
                    <option value="PM2.5">PM2.5 (µg/m³)</option>
                    <option value="PM10">PM10 (µg/m³)</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label htmlFor="report-unit" className="block text-[11px] font-semibold text-[#4F665B] mb-1">
                    Unit
                  </label>
                  <input
                    id="report-unit"
                    type="text"
                    value={measurementUnit}
                    onChange={(e) => setMeasurementUnit(e.target.value)}
                    placeholder={category === 'noise' ? 'dB(A)' : category === 'water' ? 'NTU / pH' : 'unit'}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white text-stone-900"
                  />
                </div>
              )}

              <div>
                <label htmlFor="report-value" className="block text-[11px] font-semibold text-[#4F665B] mb-1">
                  Measured value
                </label>
                <input
                  id="report-value"
                  type="number"
                  step="any"
                  min="0"
                  value={reportedValue}
                  onChange={(e) => setReportedValue(e.target.value)}
                  placeholder="Enter non-negative number"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white text-stone-900"
                />
              </div>

              <div>
                <label htmlFor="report-source" className="block text-[11px] font-semibold text-[#4F665B] mb-1">
                  Device / source (optional)
                </label>
                <input
                  id="report-source"
                  type="text"
                  value={measurementSource}
                  onChange={(e) => setMeasurementSource(e.target.value)}
                  placeholder="e.g. handheld monitor, lab test"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white text-stone-900"
                />
              </div>

              <div>
                <label htmlFor="report-avg" className="block text-[11px] font-semibold text-[#4F665B] mb-1">
                  Averaging window (optional)
                </label>
                <select
                  id="report-avg"
                  value={averagingPeriod}
                  onChange={(e) => setAveragingPeriod(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white text-stone-900"
                >
                  <option value="">Spot reading / unspecified</option>
                  <option value="24h">24-hour average</option>
                  <option value="1h">1-hour average</option>
                  <option value="spot">Instantaneous spot check</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Step 5: Optional Photo Evidence */}
        <div>
          <span className="block text-xs font-semibold text-[#103C32] uppercase tracking-wider mb-1.5">
            4. Photo Evidence (optional)
          </span>
          {isDemoSession ? (
            <PhotoUpload
              onFileSelected={setSelectedFile}
              disabled={submitting}
              localOnly
              localOnlyMessage="Demo mode keeps a local preview only and uploads nothing to real storage."
            />
          ) : !user ? (
            <>
              <PhotoUpload
                onFileSelected={setSelectedFile}
                disabled={submitting}
                localOnly
                localOnlyMessage="Pending local photo: saved on this device. Sign in and claim this report, then upload from the case page."
              />
              {selectedFile && (
                <p className="text-[11px] text-amber-800 mt-1">
                  Pending local photo: {selectedFile.name}. It will not be uploaded automatically as a guest.
                </p>
              )}
            </>
          ) : (
            <>
              <PhotoUpload onFileSelected={(f) => { setSelectedFile(f); setAssist(null); }} disabled={submitting} />
              {selectedFile && (
                <div className="mt-2 space-y-2">
                  <button type="button" onClick={runPhotoAssist} disabled={assistBusy} className="px-3 py-1.5 rounded-full border border-[#D5E1DA] text-xs font-semibold text-[#103C32] hover:bg-[#F3F8F5] disabled:opacity-50">
                    {assistBusy ? 'Checking visible indicators…' : 'Optional: check visible indicators (AI)'}
                  </button>
                  {assist && (
                    <div role="status" className="rounded-xl bg-[#F7FAF8] border border-[#E3EBE5] p-3 text-xs space-y-1.5">
                      {assist.unavailable ? (
                        <div className="text-[#5B7066]">Photo assistance unavailable: {assist.reason}</div>
                      ) : (
                        <>
                          <div className="text-[#5B7066]">Suggestions only. It never estimates pollution levels, chemical identity or responsibility.</div>
                          {assist.visibleIndicators && assist.visibleIndicators.length > 0 && (
                            <div><span className="font-semibold">Visible:</span> {assist.visibleIndicators.join(', ')}</div>
                          )}
                          {assist.proposedCategory && (
                            <div className="flex flex-wrap items-center gap-2">
                              <span><span className="font-semibold">Suggested category:</span> {assist.proposedCategory}</span>
                              <button type="button" onClick={() => handleCategoryChange(assist.proposedCategory as IncidentCategory)} className="underline font-semibold text-[#087C68]">Use category</button>
                              <button type="button" onClick={() => setAssist({ ...assist, proposedCategory: null })} className="underline text-[#5B7066]">Dismiss</button>
                            </div>
                          )}
                          {assist.uncertainObservations && assist.uncertainObservations.length > 0 && (
                            <div className="text-[#5B7066]">Uncertain: {assist.uncertainObservations.join('; ')}</div>
                          )}
                          {assist.imageQuality && !assist.imageQuality.ok && (
                            <div className="text-amber-800">Image quality: {assist.imageQuality.issues.join('; ')}</div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {!user && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            You are submitting as a guest. Guest reports do not appear in My reports until claimed after sign-in using the one-time token shown on the confirmation screen.
          </div>
        )}

        <div className="pt-3 border-t border-[#E9EFEA] flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            onClick={() => router.back()}
            disabled={submitting}
            className="text-[#4F665B]"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            className="bg-[#FFB67D] hover:bg-[#ffa863] text-[#103C32] px-6 py-2.5 rounded-full font-semibold shadow-xs"
          >
            {submitting ? 'Submitting report…' : 'Submit Report'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
