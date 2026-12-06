'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BusinessIcon } from './business-icon';
import { PILLAR_ICONS, AGENT_ICONS, routeIcon } from '../../lib/iconography';
import { StatusBadge } from './status-badge';
import { scopedGet } from './scoped-fetch';
import {
  PRODUCT_PILLARS,
  PRODUCT_MODULES,
  CONTEXTUAL_AGENTS,
} from '../../lib/product-model';
export function ProductWorkspaceTools({ held }: { held: ReadonlySet<string> }) {
  const [query, setQuery] = useState(''),
    [results, setResults] = useState<
      { id: string; title: string; type: string; href: string }[]
    >([]),
    [notices, setNotices] = useState<
      { id: string; subject: string; body: string; status: string }[]
    >([]),
    [message, setMessage] = useState('');
  return (
    <section>
      <nav aria-label="Breadcrumb">
        <Link href="/start">Account</Link> / Workspace
      </nav>
      <form
        className="product-toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          void scopedGet<typeof results>(
            `/api/v1/search?q=${encodeURIComponent(query)}`,
          ).then((result) => {
            if (result.kind === 'ok') {
              setResults(result.value);
              setMessage(
                result.value.length
                  ? ''
                  : 'No matching records are visible in this workspace.',
              );
            } else
              setMessage(
                'Search is unavailable or your session needs attention.',
              );
          });
        }}
      >
        <label htmlFor="workspace-search">Find a record</label>
        <input
          id="workspace-search"
          value={query}
          minLength={2}
          maxLength={100}
          onChange={(event) => setQuery(event.target.value)}
          type="search"
        />
        <button className="button button--secondary">
          <BusinessIcon name="search" size="sm" />
          Search
        </button>
        <button
          type="button"
          onClick={() =>
            void scopedGet<typeof notices>('/api/v1/notifications').then(
              (result) => {
                if (result.kind === 'ok') setNotices(result.value);
                else setMessage('Notifications could not be read.');
              },
            )
          }
        >
          <BusinessIcon name="notification" size="sm" /> Notifications
        </button>
      </form>
      <p role="status">{message}</p>
      {results.length ? (
        <ul>
          {results.map((row) => (
            <li key={row.id}>
              <Link href={row.href}>
                <BusinessIcon name={routeIcon(row.href)} size="sm" /> {row.type}
                : {row.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {notices.length ? (
        <aside className="card">
          <h2 className="icon-heading">
            <BusinessIcon name="notification" />
            Your notifications
          </h2>
          {notices.map((row) => (
            <article key={row.id}>
              <h3 className="icon-heading">
                <BusinessIcon
                  name="notification"
                  size="sm"
                  className="icon-attention"
                />
                {row.subject}
              </h3>
              <p>{row.body}</p>
              <small>
                Delivery: <StatusBadge status={row.status} />
              </small>
            </article>
          ))}
          <Link href="/approvals">Open the approvals inbox</Link>
        </aside>
      ) : null}
      <nav className="product-sidebar" aria-label="Product areas">
        {PRODUCT_PILLARS.map((pillar) => (
          <details key={pillar.id}>
            <summary>
              <BusinessIcon name={PILLAR_ICONS[pillar.id]} />
              {pillar.title}
              <BusinessIcon
                name="chevron-down"
                size="sm"
                className="icon-chevron"
              />
            </summary>
            <p>{pillar.description}</p>
            <Link href={pillar.href}>Open {pillar.title.toLowerCase()}</Link>
            {PRODUCT_MODULES[pillar.id].map((module) => (
              <Link key={module.href} href={module.href}>
                <BusinessIcon name={routeIcon(module.href)} size="sm" />
                {module.label}
              </Link>
            ))}
          </details>
        ))}
      </nav>
      <div className="product-toolbar">
        <Link href="/approvals">
          <BusinessIcon name="approval" size="sm" />
          Approvals & decisions
        </Link>
        <Link href="/intelligence" className="icon-assistance">
          <BusinessIcon name="assistance" size="sm" />
          Contextual assistance
        </Link>
        <Link href="/scenarios">
          <BusinessIcon name="demo" size="sm" />
          Illustrative scenarios
        </Link>
        {held.has('configurations:read') ? (
          <Link href="/configuration">
            <BusinessIcon name="configuration" size="sm" />
            Configuration Center
          </Link>
        ) : null}
      </div>
    </section>
  );
}
export function ContextualAssistance() {
  const [findings, setFindings] = useState<
    {
      agentId: string;
      recordId: string;
      title: string;
      reason: string;
      href: string;
    }[]
  >([]);
  useEffect(() => {
    void scopedGet<typeof findings>('/api/v1/contextual-assistance').then(
      (result) => {
        if (result.kind === 'ok') setFindings(result.value);
      },
    );
  }, []);
  return (
    <section>
      <p className="product-status">
        Recommendations are advisory. Authorized actors and deterministic
        controls own certification, approval and settlement. Model-backed
        recommendations require a configured model provider; no inference or
        success is fabricated.
      </p>
      <div className="product-agent-list">
        {CONTEXTUAL_AGENTS.map((agent) => (
          <article key={agent.id}>
            <p className="eyebrow">Contextual assistance</p>
            <h2 className="icon-heading">
              <BusinessIcon name={AGENT_ICONS[agent.id]} />
              {agent.title}
            </h2>
            <p>{agent.purpose}</p>
            {findings
              .filter((finding) => finding.agentId === agent.id)
              .map((finding) => (
                <p key={finding.recordId}>
                  <Link href={finding.href}>
                    {finding.title}: {finding.reason}
                  </Link>
                </p>
              ))}
            <Link href={agent.href} className="icon-label">
              <BusinessIcon name={routeIcon(agent.href)} size="sm" />
              Review the authoritative workspace
            </Link>
            <Link href="/configuration">Review capability configuration</Link>
          </article>
        ))}
      </div>
    </section>
  );
}
