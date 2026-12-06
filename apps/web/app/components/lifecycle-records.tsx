'use client';
import { useEffect, useState } from 'react';
import { BusinessIcon } from './business-icon';
import { recordIcon } from '../../lib/iconography';
import { StatusBadge } from './status-badge';
import { scopedGet, type ScopedResult } from './scoped-fetch';

type Row = {
  id: string;
  title?: string;
  contractNumber?: string;
  invoiceNumber?: string;
  status?: string;
};
export function LifecycleRecords({
  types,
  revision,
}: {
  types: readonly string[];
  revision: number;
}) {
  const [selected, setSelected] = useState(types[0] ?? 'contracts');
  const [page, setPage] =
    useState<ScopedResult<{ items: Row[]; nextCursor?: string }>>();
  const [cursor, setCursor] = useState<string>();
  useEffect(() => {
    let active = true;
    setPage(undefined);
    void scopedGet<{ items: Row[]; nextCursor?: string } | Row[]>(
      `/api/v1/${selected}?limit=20${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`,
    ).then((result) => {
      if (!active) return;
      setPage(
        result.kind === 'ok'
          ? {
              kind: 'ok',
              value: Array.isArray(result.value)
                ? { items: result.value }
                : result.value,
            }
          : result,
      );
    });
    return () => {
      active = false;
    };
  }, [selected, cursor, revision]);
  return (
    <aside className="panel">
      <h2>Workspace records</h2>
      <label htmlFor="lifecycle-record-type">Record type</label>
      <select
        id="lifecycle-record-type"
        value={selected}
        onChange={(event) => {
          setSelected(event.target.value);
          setCursor(undefined);
        }}
      >
        {types.map((type) => (
          <option key={type} value={type}>
            {type.replaceAll('-', ' ')}
          </option>
        ))}
      </select>
      {!page ? (
        <p role="status">
          <BusinessIcon
            name="processing"
            className="icon-processing"
            size="sm"
          />{' '}
          Loading records…
        </p>
      ) : page.kind === 'ok' ? (
        <>
          <ul>
            {page.value.items.map((row) => (
              <li key={row.id}>
                <a href={`/records/${selected}/${encodeURIComponent(row.id)}`}>
                  <BusinessIcon name={recordIcon(selected)} size="sm" />{' '}
                  {row.title ??
                    row.contractNumber ??
                    row.invoiceNumber ??
                    row.id}
                </a>{' '}
                {row.status ? <StatusBadge status={row.status} /> : null}
                <br />
                <code>{row.id}</code>
              </li>
            ))}
          </ul>
          {page.value.items.length === 0 ? (
            <p>No records in this workspace.</p>
          ) : null}
          {page.value.nextCursor ? (
            <button
              type="button"
              onClick={() => setCursor(page.value.nextCursor)}
            >
              Next page
            </button>
          ) : null}
          {cursor ? (
            <button type="button" onClick={() => setCursor(undefined)}>
              First page
            </button>
          ) : null}
        </>
      ) : (
        <p role="status">
          {page.kind === 'signed-out'
            ? 'Sign in to see workspace records.'
            : page.kind === 'forbidden'
              ? 'Your role cannot read this type of record.'
              : page.kind === 'error'
                ? page.detail
                : 'The requested records were not found.'}
        </p>
      )}
    </aside>
  );
}
