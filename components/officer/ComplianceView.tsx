'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { Incident, IncidentCategory } from '@/lib/types';
import { STANDARDS_REGISTRY, type RegulatoryStandard } from '@/lib/standards';
import { api } from '@/lib/api';
import { safeHttpUrl } from '@/lib/safeUrl';

type CatFilter = 'all' | IncidentCategory;

export function ComplianceView() {
  const searchParams = useSearchParams();
  const initialId = searchParams.get('standard') || STANDARDS_REGISTRY[0].id;

  const [category, setCategory] = useState<CatFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(initialId);
  const [cases, setCases] = useState<Incident[]>([]);

  useEffect(() => {
    api<{ items: Incident[] }>('/api/officer/incidents?tab=all&pageSize=50')
      .then((res) => setCases(res.items || []))
      .catch(() => setCases([]));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return STANDARDS_REGISTRY.filter((std) => {
      if (category !== 'all' && std.category !== category) return false;
      if (!q) return true;
      return [std.code, std.name, std.authority, std.jurisdiction, std.excerpt, std.thresholdText]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [category, query]);

  // Clear out-of-filter selection automatically when filter changes
  useEffect(() => {
    if (filtered.length === 0) {
      setSelectedId('');
    } else if (!filtered.some((s) => s.id === selectedId)) {
      setSelectedId(filtered[0].id);
    }
  }, [filtered, selectedId]);

  const selected: RegulatoryStandard | null =
    filtered.find((s) => s.id === selectedId) || null;

  const linkedCases = useMemo(() => {
    if (!selected) return [];
    return cases.filter((c) => {
      if (selected.pollutant) return c.category === 'air' && c.pollutant === selected.pollutant;
      return c.category === selected.category;
    });
  }, [cases, selected]);

  return (
    <div className="space-y-5">
      <div>
        <div className="text-[11px] uppercase tracking-[0.16em] text-[#087C68] font-semibold">
          Versioned Regulatory Registry
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#103C32] mt-0.5">Compliance Library</h1>
        <p className="text-sm text-[#5B7066]">
          Primary Indian standards referenced in screening checks. Automated comparisons support human review and are not official legal rulings.
        </p>
      </div>

      {/* Filters */}
      <div className="rounded-xl bg-white border border-[#DCE7DF] p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div role="tablist" aria-label="Filter standards by category" className="flex flex-wrap gap-1.5">
          {(['all', 'air', 'waste', 'noise', 'water'] as CatFilter[]).map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={category === cat}
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize transition ${
                category === cat
                  ? 'bg-[#103C32] text-white'
                  : 'bg-[#F3F7F4] text-[#4F665B] hover:bg-[#E4EEE7]'
              }`}
            >
              {cat === 'waste' ? 'Waste & Land' : cat}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search code, authority, or clause…"
          aria-label="Search compliance standards"
          className="md:w-72 px-3.5 py-2 text-xs rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[22px] bg-white border border-[#DCE7DF] p-12 text-center space-y-2">
          <div className="text-sm font-semibold text-[#103C32]">No standards match your filters</div>
          <button
            type="button"
            onClick={() => {
              setCategory('all');
              setQuery('');
            }}
            className="mt-1 px-4 py-1.5 rounded-full border border-[#DCE7DF] text-xs font-medium text-[#103C32]"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((std) => {
              const active = std.id === selected?.id;
              return (
                <button
                  key={std.id}
                  type="button"
                  onClick={() => setSelectedId(std.id)}
                  aria-pressed={active}
                  className={`text-left rounded-xl p-5 border transition space-y-2.5 ${
                    active
                      ? 'bg-[#103C32] text-white border-[#103C32] shadow-sm'
                      : 'bg-white text-[#103C32] border-[#DCE7DF] hover:border-[#087C68]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider">
                    <span className={active ? 'text-[#B0EFD1]' : 'text-[#087C68]'}>{std.code}</span>
                    <span className={`px-2 py-0.5 rounded-full ${active ? 'bg-white/15 text-white' : 'bg-[#EFF5F1] text-[#355246]'}`}>
                      {std.bindingType === 'binding' ? 'Binding' : 'Guideline'}
                    </span>
                  </div>
                  <div className="text-base font-semibold">{std.name}</div>
                  <p className={`text-xs line-clamp-2 ${active ? 'text-[#DCEBE4]' : 'text-[#5B7066]'}`}>
                    {std.thresholdText}
                  </p>
                  <div className={`text-[11px] ${active ? 'text-[#A8C9BA]' : 'text-[#6B8076]'}`}>
                    {std.authority}
                  </div>
                </button>
              );
            })}
          </div>

          {selected && (
            <aside className="rounded-[22px] bg-white border border-[#DCE7DF] p-5 space-y-4">
              <div>
                <div className="text-[11px] font-mono font-semibold text-[#087C68]">{selected.code}</div>
                <h2 className="text-xl font-semibold text-[#103C32] mt-0.5">{selected.name}</h2>
                <div className="text-xs text-[#5B7066] mt-0.5">
                  {selected.authority} · {selected.jurisdiction}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F7FAF8] border border-[#E3EBE5] space-y-1">
                <div className="text-[11px] uppercase tracking-wider text-[#5B7066] font-semibold">
                  Reference Threshold
                </div>
                <div className="text-sm font-semibold text-[#103C32]">{selected.thresholdText}</div>
                <div className="text-[11px] text-[#6B8076]">Version: {selected.version}</div>
              </div>

              <p className="text-xs text-[#3D574C] leading-relaxed">{selected.excerpt}</p>
              <p className="text-xs text-[#5B7066] bg-amber-50/70 border border-amber-200/80 rounded-xl p-3">
                {selected.applicabilityNote}
              </p>

              <a
                href={safeHttpUrl(selected.sourceUrl) || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full text-center px-4 py-2.5 rounded-full bg-[#103C32] hover:bg-[#0c2f27] text-white text-xs font-semibold transition"
              >
                Open Primary Document ↗
              </a>

              <div className="pt-3 border-t border-[#E9EFEA] space-y-2">
                <div className="text-xs font-semibold text-[#103C32]">
                  Linked cases ({linkedCases.length})
                </div>
                {linkedCases.length === 0 ? (
                  <p className="text-xs text-[#6B8076]">No cases currently reference this category.</p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {linkedCases.slice(0, 6).map((c) => (
                      <Link
                        key={c.id}
                        href={`/cases/${encodeURIComponent(c.id)}`}
                        className="block p-2 rounded-lg bg-[#F7FAF8] hover:bg-[#ECF5F0] text-xs text-[#103C32]"
                      >
                        <div className="font-semibold truncate">{c.title}</div>
                        <div className="text-[11px] text-[#5B7066] capitalize">{c.status.replace('_', ' ')}</div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
