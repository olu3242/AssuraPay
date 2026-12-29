'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BusinessIcon } from './business-icon';
import { scopedGet, scopedRequest, type ScopedResult } from './scoped-fetch';
import type { ContextualFinding } from '../../lib/contextual-assistance';
import type { AdvisoryResult } from '../../lib/workspace-advisory';

/** Advisory only. Role lens changes copy and color, never authority. */
export function WorkspaceAssistanceSummary({
  lens,
  canRank,
}: {
  lens?: 'buyer' | 'seller';
  canRank: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<ScopedResult<
    ContextualFinding[]
  > | null>(null);
  const [ranking, setRanking] = useState<ScopedResult<AdvisoryResult> | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void scopedGet<ContextualFinding[]>('/api/v1/contextual-assistance').then(
      (value) => {
        if (active) setResult(value);
      },
    );
    return () => {
      active = false;
    };
  }, [open]);

  const findings =
    ranking?.kind === 'ok'
      ? ranking.value.findings
      : result?.kind === 'ok'
        ? result.value.slice(0, 3)
        : [];
  const live = ranking?.kind === 'ok' && ranking.value.source === 'live-model';

  return (
    <section
      className="card workspace-advisory"
      data-commercial-view={lens}
      data-testid="workspace-ai-assistance"
      aria-labelledby="workspace-assistance-title"
    >
      <h2 id="workspace-assistance-title" className="icon-heading">
        <BusinessIcon name="assistance" /> AI-native assistance
      </h2>
      <p>
        {lens === 'buyer'
          ? 'Prioritize agreement and delivery reviews before payment decisions.'
          : lens === 'seller'
            ? 'Prioritize delivery tasks and resolve evidence gaps before requesting review.'
            : 'Prioritize the workflow findings you have permission to see.'}
      </p>
      <button
        type="button"
        className="button button--secondary"
        aria-expanded={open}
        aria-controls="workspace-assistance-findings"
        disabled={busy}
        onClick={() => {
          setResult(null);
          setRanking(null);
          setOpen((value) => !value);
        }}
      >
        {open ? 'Hide recommendations' : 'View recommendations'}
      </button>
      {open && (
        <div
          id="workspace-assistance-findings"
          className="workspace-advisory-body"
          aria-live="polite"
        >
          {!result ? (
            <p role="status">Checking your workspace records…</p>
          ) : result.kind === 'ok' ? (
            result.value.length ? (
              <>
                <p>
                  {result.value.length} authorized advisory finding
                  {result.value.length === 1 ? '' : 's'}.
                </p>
                {canRank && (
                  <button
                    type="button"
                    className="button button--secondary"
                    disabled={busy}
                    data-testid="workspace-ai-rank"
                    onClick={async () => {
                      setBusy(true);
                      setRanking(null);
                      try {
                        setRanking(
                          await scopedRequest<AdvisoryResult>(
                            '/api/v1/contextual-assistance/rank',
                            { body: {}, idempotencyKey: crypto.randomUUID() },
                          ),
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {busy ? 'Prioritizing…' : 'Prioritize with AI'}
                  </button>
                )}
                <p className="account-muted" data-testid="workspace-ai-source">
                  {live
                    ? 'Live AI prioritization · authorized record findings only'
                    : ranking
                      ? 'Live AI unavailable or not configured. Showing record-based guidance.'
                      : canRank
                        ? 'Record-based guidance · AI prioritization is optional.'
                        : 'Record-based guidance · AI prioritization requires agreement read access.'}
                </p>
                <ul>
                  {findings.map((finding, index) => (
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
                records. Use your workspace steps to get started.
              </p>
            )
          ) : (
            <p role="status">
              Recommendations could not be read. Check your active workspace and
              session, then try again.
            </p>
          )}
          <p className="account-muted">
            Recommendations are not decisions. AI never certifies delivery,
            approves release or moves funds.
          </p>
          <Link href="/intelligence" className="icon-label">
            Open contextual assistance
          </Link>
        </div>
      )}
    </section>
  );
}
