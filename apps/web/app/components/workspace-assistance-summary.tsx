'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BusinessIcon } from './business-icon';
import { scopedGet, type ScopedResult } from './scoped-fetch';

type Finding = {
  agentId: string;
  recordId: string;
  title: string;
  reason: string;
  href: string;
};

/** A lazy, read-only view of the existing scoped contextual-assistance engine. */
export function WorkspaceAssistanceSummary() {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<ScopedResult<Finding[]> | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void scopedGet<Finding[]>('/api/v1/contextual-assistance').then((value) => {
      if (active) setResult(value);
    });
    return () => {
      active = false;
    };
  }, [open]);

  return (
    <section
      className="card"
      data-testid="workspace-ai-assistance"
      aria-labelledby="workspace-assistance-title"
    >
      <h2 id="workspace-assistance-title" className="icon-heading">
        <BusinessIcon name="assistance" /> AI-native assistance
      </h2>
      <p>
        Review advisory findings drawn from records you are authorized to see.
        Certification, approval and settlement stay with authorized people and
        governed controls.
      </p>
      <button
        type="button"
        className="button button--secondary"
        aria-expanded={open}
        aria-controls="workspace-assistance-findings"
        onClick={() => {
          setResult(null);
          setOpen((value) => !value);
        }}
      >
        {open ? 'Hide recommendations' : 'View recommendations'}
      </button>
      {open && (
        <div id="workspace-assistance-findings" aria-live="polite">
          {!result ? (
            <p role="status">Checking your workspace records…</p>
          ) : result.kind === 'ok' ? (
            result.value.length ? (
              <>
                <p>
                  {result.value.length} advisory finding
                  {result.value.length === 1 ? '' : 's'} in this workspace.
                </p>
                <ul>
                  {result.value.slice(0, 3).map((finding, index) => (
                    <li key={`${finding.agentId}-${finding.recordId}-${index}`}>
                      <Link href={finding.href}>{finding.title}</Link>:{' '}
                      {finding.reason}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>
                No advisory findings are currently visible in your authorized
                records.
              </p>
            )
          ) : (
            <p role="status">
              Recommendations could not be read. Check your active workspace and
              session, then try again.
            </p>
          )}
          <p className="account-muted">
            Deterministic record findings; no model inference or automated
            approval is implied.
          </p>
          <Link href="/intelligence" className="icon-label">
            Open contextual assistance
          </Link>
        </div>
      )}
    </section>
  );
}
