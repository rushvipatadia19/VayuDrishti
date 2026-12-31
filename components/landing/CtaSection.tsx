'use client';

import React from 'react';

export function CtaSection({ onJump }: { onJump: (id: string) => void }) {
  return (
    <section className="vayu-cta" aria-labelledby="vayu-cta-heading">
      <div className="vayu-cta-wrap">
        <div className="vayu-cta-inner">
          <div className="vayu-cta-blob" aria-hidden="true" />
          <h2 id="vayu-cta-heading" className="vayu-serif">
            Make the <i className="vayu-serif-italic">invisible</i>
            <br />
            accountable.
          </h2>
          <div className="vayu-cta-row">
            <p>
              Start with one concern. Leave with an evidence‑backed assessment and a case
              you can track to closure.
            </p>
            <div className="vayu-cta-actions">
              <button
                type="button"
                onClick={() => onJump('report-flow')}
                className="vayu-cta-btn vayu-cta-btn-solid"
              >
                <span>Report a concern</span>
                <span className="vayu-cta-arr" aria-hidden="true">
                  →
                </span>
              </button>
              <button
                type="button"
                onClick={() => onJump('realms')}
                className="vayu-cta-btn vayu-cta-btn-ghost"
              >
                Explore the realms
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
