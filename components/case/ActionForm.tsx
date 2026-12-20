'use client';

import React, { useState } from 'react';
import type { CaseEvent, EventVisibility, Incident } from '@/lib/types';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/lib/AuthContext';

interface ActionFormProps {
  incident: Incident;
  onEventAdded: (event: CaseEvent) => void;
}

export function ActionForm({ incident, onEventAdded }: ActionFormProps) {
  const { user, role, authState } = useAuth();
  const [text, setText] = useState('');
  const [visibility, setVisibility] = useState<EventVisibility>('resident');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isClosed = incident.status === 'closed';
  const isOfficerOrAdmin =
    Boolean(user) && authState === 'verified' && (role === 'officer' || role === 'admin');

  if (!isOfficerOrAdmin) {
    return null;
  }

  if (isClosed) {
    return (
      <Card className="p-4 bg-[#F7FAF8] border-[#DDE7DF] text-xs text-[#5B7066] italic text-center">
        This case is closed. Corrective action logging is locked.
      </Card>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const ev = await api<CaseEvent>(`/api/incidents/${encodeURIComponent(incident.id)}/events`, {
        method: 'POST',
        body: JSON.stringify({
          kind: visibility === 'internal' ? 'note' : 'action',
          text: text.trim(),
          visibility,
          imageUrl: null,
        }),
      });
      onEventAdded(ev);
      setText('');
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="p-5 bg-white border-[#DDE7DF] space-y-3 rounded-2xl">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h3 className="font-semibold text-[#103C32] text-sm">
            Record Corrective Action or Officer Note
          </h3>
          <p className="text-[11px] text-[#5B7066]">
            Choose whether this update is visible to the reporting resident or internal to officers only.
          </p>
        </div>

        <div className="inline-flex rounded-full bg-[#EEF4F0] p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setVisibility('resident')}
            className={`px-3 py-1 rounded-full transition ${
              visibility === 'resident' ? 'bg-[#103C32] text-white' : 'text-[#4F665B]'
            }`}
          >
            Resident update
          </button>
          <button
            type="button"
            onClick={() => setVisibility('internal')}
            className={`px-3 py-1 rounded-full transition ${
              visibility === 'internal' ? 'bg-[#103C32] text-white' : 'text-[#4F665B]'
            }`}
          >
            Internal note
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <textarea
          rows={2}
          required
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            visibility === 'internal'
              ? 'Internal note (never shown to residents or public trackers)...'
              : 'e.g. Field team scheduled site inspection and dust-suppression review.'
          }
          className="w-full px-3 py-2 text-xs border border-[#D5E1DA] rounded-xl text-[#103C32] focus:outline-none focus:ring-2 focus:ring-[#103C32]/20"
        />

        <div className="flex justify-end">
          <Button
            type="submit"
            disabled={submitting || !text.trim()}
            className="bg-[#103C32] hover:bg-[#0c2f27] text-white text-xs px-4 py-2 rounded-full"
          >
            {submitting
              ? 'Saving…'
              : visibility === 'internal'
              ? 'Save Internal Note'
              : 'Record Action Update'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
