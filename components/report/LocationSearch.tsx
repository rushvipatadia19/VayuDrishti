'use client';

import React, { useState, useEffect, useRef } from 'react';
import type { GeocodeResult } from '@/app/api/geocode/route';

interface LocationSearchProps {
  value: string;
  onTextChange: (text: string) => void;
  onSelect: (location: GeocodeResult) => void;
  onClear?: () => void;
  selectedCoords?: { lat: number; lng: number } | null;
}

export function LocationSearch({
  value,
  onTextChange,
  onSelect,
  onClear,
  selectedCoords,
}: LocationSearchProps) {
  const [suggestions, setSuggestions] = useState<GeocodeResult[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    // Always propagate typed text immediately and clear stale coordinates in parent
    onTextChange(val);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (val.trim().length < 2) {
      setSuggestions([]);
      setIsOpen(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    debounceTimerRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(val.trim())}`);
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setSuggestions(json.data);
          setStatusMessage(typeof json.message === 'string' ? json.message : null);
          setIsOpen(true);
        } else {
          setSuggestions([]);
          setStatusMessage(typeof json.error === 'string' ? json.error : null);
        }
      } catch {
        setSuggestions([]);
        setStatusMessage('Unable to reach geocoding service. You can still type the area name manually.');
        setIsOpen(true);
      } finally {
        setLoading(false);
      }
    }, 350);
  }

  function handleSelectSuggestion(item: GeocodeResult) {
    setIsOpen(false);
    onSelect(item);
  }

  return (
    <div ref={wrapperRef} className="relative w-full">
      <div className="relative flex items-center">
        <input
          id="report-location-search"
          type="text"
          value={value}
          onChange={handleInputChange}
          placeholder="Search city, area, street or landmark in India..."
          className="w-full px-3.5 py-2.5 pr-16 text-sm bg-white border border-stone-300 rounded-xl text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#103C32]/20 focus:border-[#103C32] transition"
        />
        {loading && (
          <div className="absolute right-10 text-stone-400" aria-label="Searching locations">
            <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
          </div>
        )}
        {value && (
          <button
            type="button"
            onClick={() => {
              onTextChange('');
              setSuggestions([]);
              setIsOpen(false);
              onClear?.();
            }}
            aria-label="Clear location"
            className="absolute right-2.5 px-2 py-0.5 text-xs text-stone-500 hover:text-stone-900 rounded"
          >
            Clear
          </button>
        )}
      </div>

      {selectedCoords && (
        <div className="mt-1.5 flex items-center gap-2 text-xs text-[#103C32] bg-[#E3F4EB] px-2.5 py-1.5 rounded-lg border border-[#BBDCCB]">
          <span className="font-semibold">Coordinates matched:</span>
          <span className="tabular-nums">
            {selectedCoords.lat.toFixed(4)}°N, {selectedCoords.lng.toFixed(4)}°E
          </span>
        </div>
      )}

      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white rounded-xl shadow-lg border border-stone-200 max-h-60 overflow-y-auto">
          {suggestions.length > 0 ? (
            suggestions.map((item, idx) => (
              <button
                key={`${item.placeId}-${idx}`}
                type="button"
                onClick={() => handleSelectSuggestion(item)}
                className="w-full text-left px-3.5 py-2.5 text-xs border-b border-stone-100 last:border-0 hover:bg-[#EDF7F1] focus:bg-[#EDF7F1] focus:outline-none transition-colors"
              >
                <div className="font-semibold text-stone-900">{item.name}</div>
                <div className="text-stone-500 mt-0.5">{item.formatted}</div>
                <div className="text-[10px] text-stone-400 mt-0.5 font-mono">
                  {item.lat.toFixed(4)}°N, {item.lng.toFixed(4)}°E
                </div>
              </button>
            ))
          ) : (
            <div className="px-3.5 py-3 text-xs text-stone-500 text-center">
              {statusMessage || 'No matching locations found — you can still type the area name manually.'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
