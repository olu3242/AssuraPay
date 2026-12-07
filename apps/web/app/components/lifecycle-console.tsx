'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  LIFECYCLE_ACTIONS,
  prepareLifecycleRequest,
  type ActionField,
  type LifecycleAction,
  type LifecycleStage,
} from '../../lib/lifecycle-actions';
import { scopedGet, scopedRequest } from './scoped-fetch';
import { LookupInput } from './lookup-input';
import { BusinessIcon } from './business-icon';
import { actionIcon } from '../../lib/iconography';
import { LifecycleRecords } from './lifecycle-records';

type Values = Record<string, unknown>;
const initial = (fields: ActionField[]): Values =>
  Object.fromEntries(
    fields.map((field) => [
      field.key,
      field.initial ??
        (field.kind === 'boolean'
          ? false
          : field.kind === 'rows'
            ? []
            : field.kind === 'object'
              ? initial(field.fields ?? [])
              : ''),
    ]),
  );

export function serializeFields(fields: ActionField[], values: Values): Values {
  return Object.fromEntries(
    fields.flatMap((field) => {
      const value = values[field.key];
      if (field.kind === 'object')
        return [
          [
            field.key,
            serializeFields(field.fields ?? [], (value ?? {}) as Values),
          ],
        ];
      if (field.kind === 'rows') {
        const rows = Array.isArray(value) ? value : [];
        if (field.required && rows.length === 0)
          throw new Error(
            `Add at least one ${field.label.toLowerCase()} entry.`,
          );
        return [
          [
            field.key,
            rows.map((row) =>
              serializeFields(field.fields ?? [], row as Values),
            ),
          ],
        ];
      }
      if (field.kind === 'list')
        return [
          [
            field.key,
            String(value ?? '')
              .split(/\r?\n/)
              .map((entry) => entry.trim())
              .filter(Boolean),
          ],
        ];
      if (field.kind === 'boolean') return [[field.key, value === true]];
      if (value === '' || value === undefined) {
        if (field.required) throw new Error(`${field.label} is required.`);
        return [];
      }
      if (field.kind === 'number') {
        const numeric = Number(value);
        if (!Number.isFinite(numeric))
          throw new Error(`${field.label} must be a number.`);
        return [[field.key, numeric]];
      }
      return [[field.key, value]];
    }),
  );
}

function Fields({
  fields,
  values,
  onChange,
  prefix,
}: {
  fields: ActionField[];
  values: Values;
  onChange: (next: Values) => void;
  prefix: string;
}) {
  return (
    <>
      {fields.map((field) => {
        const id = `${prefix}-${field.key}`;
        const update = (value: unknown) =>
          onChange({ ...values, [field.key]: value });
        if (field.kind === 'object')
          return (
            <fieldset key={id}>
              <legend>{field.label}</legend>
              <Fields
                fields={field.fields ?? []}
                values={(values[field.key] ?? {}) as Values}
                prefix={id}
                onChange={update}
              />
            </fieldset>
          );
        if (field.kind === 'rows') {
          const rows = (
            Array.isArray(values[field.key]) ? values[field.key] : []
          ) as Values[];
          return (
            <fieldset key={id}>
              <legend>{field.label}</legend>
              {rows.map((row, index) => (
                <div className="card" key={index}>
                  <Fields
                    fields={field.fields ?? []}
                    values={row}
                    prefix={`${id}-${index}`}
                    onChange={(next) =>
                      update(
                        rows.map((value, position) =>
                          position === index ? next : value,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="button button--secondary"
                    onClick={() =>
                      update(rows.filter((_, position) => position !== index))
                    }
                  >
                    Remove entry {index + 1}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="button button--secondary"
                onClick={() => update([...rows, initial(field.fields ?? [])])}
              >
                Add entry
              </button>
            </fieldset>
          );
        }
        if (field.kind === 'boolean')
          return (
            <label key={id} htmlFor={id} className="lifecycle-check">
              <input
                id={id}
                type="checkbox"
                checked={values[field.key] === true}
                onChange={(event) => update(event.target.checked)}
              />{' '}
              {field.label}
            </label>
          );
        return (
          <div key={id} className="lifecycle-field">
            <label htmlFor={id}>
              {field.label}
              {field.required ? ' *' : ''}
            </label>
            {field.kind === 'select' ? (
              <select
                id={id}
                required={field.required}
                value={String(values[field.key] ?? '')}
                onChange={(event) => update(event.target.value)}
              >
                <option value="">Choose…</option>
                {field.options?.map((option) => (
                  <option key={option} value={option}>
                    {option.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            ) : ['long', 'list'].includes(field.kind) ? (
              <textarea
                id={id}
                rows={4}
                required={field.required}
                value={String(values[field.key] ?? '')}
                onChange={(event) => update(event.target.value)}
                aria-describedby={
                  field.kind === 'list' ? `${id}-hint` : undefined
                }
              />
            ) : field.key === 'id' || field.key.endsWith('Id') ? (
              <LookupInput
                id={id}
                required={field.required}
                value={String(values[field.key] ?? '')}
                onChange={update}
              />
            ) : (
              <input
                id={id}
                type={
                  field.kind === 'number'
                    ? 'number'
                    : field.kind === 'date'
                      ? 'date'
                      : 'text'
                }
                step={field.key.endsWith('Minor') ? 1 : 'any'}
                required={field.required}
                value={String(values[field.key] ?? '')}
                onChange={(event) => update(event.target.value)}
              />
            )}
            {field.kind === 'list' ? (
              <small id={`${id}-hint`}>One value per line.</small>
            ) : null}
          </div>
        );
      })}
    </>
  );
}

function ActionForm({
  action,
  onReceipt,
}: {
  action: LifecycleAction;
  onReceipt: (receipt: { title: string; id: string }) => void;
}) {
  const [values, setValues] = useState<Values>(() => initial(action.fields));
  const [presets, setPresets] = useState<{
    performanceTemplates: {
      id: string;
      name: string;
      milestones: {
        title: string;
        evidence: string[];
        acceptanceCriteria: string[];
      }[];
    }[];
    agreementTemplates: { id: string; name: string }[];
  }>();
  useEffect(() => {
    if (
      !['deliverable', 'milestone', 'completion-rules', 'draft'].includes(
        action.id,
      )
    )
      return;
    let cancelled = false;
    void scopedGet<NonNullable<typeof presets>>('/api/v1/product-context').then(
      (result) => {
        if (!cancelled && result.kind === 'ok') setPresets(result.value);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [action.id]);
  const [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [checkoutUrl, setCheckoutUrl] = useState<string>();
  const key = useRef<string | undefined>(undefined);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      if (action.financial && !reviewed)
        throw new Error(
          'Review and confirm this sandbox instruction before submitting.',
        );
      const request = prepareLifecycleRequest(
        action,
        serializeFields(action.fields, values),
      );
      if (request.path === '/api/v1/contracts') {
        try {
          request.body.analyticsConsent =
            localStorage.getItem('assurapay-conversion-consent') === 'true';
        } catch {}
      }
      key.current ??= crypto.randomUUID();
      const result = await scopedRequest<Record<string, unknown>>(
        request.path,
        { body: request.body, idempotencyKey: key.current },
      );
      if (result.kind !== 'ok')
        throw new Error(
          result.kind === 'signed-out'
            ? 'Sign in before continuing.'
            : result.kind === 'forbidden'
              ? 'Your current workspace or role does not permit this action.'
              : result.kind === 'not-found'
                ? 'The referenced record was not found in this workspace.'
                : result.detail,
        );
      const record = result.value;
      if (typeof record.id === 'string')
        onReceipt({ title: action.title, id: record.id });
      if (typeof record.reference === 'string')
        onReceipt({ title: 'Provider reference', id: record.reference });
      if (typeof record.checkoutUrl === 'string') {
        const url = new URL(record.checkoutUrl);
        if (
          url.protocol === 'https:' &&
          (url.hostname === 'paystack.com' ||
            url.hostname.endsWith('.paystack.com'))
        )
          setCheckoutUrl(url.toString());
      }
      for (const [field, value] of Object.entries(record))
        if (field.endsWith('Id') && typeof value === 'string')
          onReceipt({ title: field.replace(/([A-Z])/g, ' $1'), id: value });
      const status =
        typeof record.status === 'string' ? ` Status: ${record.status}.` : '';
      const blockers = Array.isArray(record.blockers)
        ? ` ${record.blockers.join(', ')}`
        : '';
      setMessage({
        ok: true,
        text: `The platform recorded the action.${status}${blockers}`,
      });
    } catch (error) {
      setMessage({
        ok: false,
        text:
          error instanceof Error
            ? error.message
            : 'The action could not be recorded.',
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="panel lifecycle-form"
      onSubmit={submit}
      data-testid={`action-${action.id}`}
    >
      <h2 className="icon-heading">
        <BusinessIcon
          name={actionIcon(action.id, action.financial)}
          className={action.financial ? 'icon-financial-approval' : undefined}
        />
        {action.title}
      </h2>
      {presets?.performanceTemplates?.length &&
      ['deliverable', 'milestone', 'completion-rules'].includes(action.id) ? (
        <label>
          Use a reviewed performance template
          <select
            defaultValue=""
            onChange={(event) => {
              const [id, index] = event.target.value.split(':');
              const milestone = presets.performanceTemplates.find(
                (row) => row.id === id,
              )?.milestones[Number(index)];
              if (!milestone) return;
              setValues((current) => ({
                ...current,
                ...(action.id === 'deliverable'
                  ? {
                      title: milestone.title,
                      acceptanceCriteria:
                        milestone.acceptanceCriteria.join('\n'),
                      evidenceRequirements: milestone.evidence.join('\n'),
                    }
                  : action.id === 'milestone'
                    ? { title: milestone.title }
                    : {
                        criteria: milestone.acceptanceCriteria.map(
                          (description, index) => ({
                            key: `criterion-${index + 1}`,
                            description,
                            mandatory: true,
                            evaluationType: 'MANUAL',
                          }),
                        ),
                        evidenceRequirements: milestone.evidence.join('\n'),
                      }),
              }));
              key.current = undefined;
              setReviewed(false);
            }}
          >
            <option value="" disabled>
              Choose a template milestone
            </option>
            {presets.performanceTemplates.flatMap((template) =>
              template.milestones.map((milestone, index) => (
                <option
                  key={`${template.id}:${index}`}
                  value={`${template.id}:${index}`}
                >
                  {template.name}: {milestone.title}
                </option>
              )),
            )}
          </select>
        </label>
      ) : null}
      {presets?.agreementTemplates?.length && action.id === 'draft' ? (
        <label>
          Use a published agreement template
          <select
            defaultValue=""
            onChange={(event) => {
              setValues((current) => ({
                ...current,
                templateVersionId: event.target.value,
              }));
              key.current = undefined;
            }}
          >
            <option value="" disabled>
              Choose a published template
            </option>
            {presets.agreementTemplates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <p>
        Required fields are marked *. The platform checks your authority and the
        record’s current state.
      </p>
      <fieldset disabled={busy}>
        <Fields
          fields={action.fields}
          values={values}
          prefix={action.id}
          onChange={(next) => {
            setValues(next);
            key.current = undefined;
            setReviewed(false);
          }}
        />
      </fieldset>
      {action.financial ? (
        <label className="lifecycle-check">
          <input
            type="checkbox"
            required
            checked={reviewed}
            onChange={(event) => setReviewed(event.target.checked)}
          />{' '}
          I have reviewed the recipient, reference, currency and amount. This is
          a sandbox instruction.
        </label>
      ) : null}
      <button type="submit" className="button button--primary" disabled={busy}>
        <BusinessIcon
          name={busy ? 'processing' : actionIcon(action.id, action.financial)}
          size="sm"
          className={
            busy
              ? 'icon-processing'
              : action.financial
                ? 'icon-financial-approval'
                : undefined
          }
        />{' '}
        {busy ? 'Recording…' : action.title}
      </button>
      {message ? (
        <p
          role={message.ok ? 'status' : 'alert'}
          data-testid={message.ok ? 'action-success' : 'action-error'}
        >
          <BusinessIcon
            name={message.ok ? 'confirmed' : 'exception'}
            size="sm"
            className={message.ok ? 'icon-confirmation' : undefined}
          />{' '}
          {message.text}
        </p>
      ) : null}
      {checkoutUrl ? (
        <a
          className="button button--secondary"
          href={checkoutUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open sandbox checkout
        </a>
      ) : null}
    </form>
  );
}

export function LifecycleConsole({ stage }: { stage: LifecycleStage }) {
  const actions = LIFECYCLE_ACTIONS.filter((action) => action.stage === stage);
  const [selected, setSelected] = useState(actions[0]?.id ?? '');
  const [receipts, setReceipts] = useState<{ title: string; id: string }[]>([]);
  const active = actions.find((action) => action.id === selected);
  const recordTypes: Record<LifecycleStage, string[]> = {
    agreements: ['contracts'],
    planning: [
      'performance-blueprints',
      'milestones',
      'definition-of-done-packages',
    ],
    delivery: ['execution-workspaces', 'milestones'],
    completion: ['completion-certificates', 'milestones'],
    settlement: [
      'payment-eligibility',
      'financial-entitlements',
      'invoices',
      'funding-commitments',
      'fund-reservations',
    ],
    finance: [
      'release-requests',
      'payment-instructions',
      'reconciliation-records',
      'ledger-entries',
      'final-settlement-accounts',
    ],
    providers: ['payment-instructions', 'funding-commitments'],
  };
  return (
    <section className="lifecycle-console" data-testid={`lifecycle-${stage}`}>
      <label htmlFor={`stage-${stage}`}>Choose the next action</label>
      <select
        id={`stage-${stage}`}
        value={selected}
        onChange={(event) => setSelected(event.target.value)}
      >
        {actions.map((action) => (
          <option key={action.id} value={action.id}>
            {action.title}
          </option>
        ))}
      </select>
      {active ? (
        <ActionForm
          key={active.id}
          action={active}
          onReceipt={(receipt) =>
            setReceipts((current) =>
              current.some((entry) => entry.id === receipt.id)
                ? current
                : [...current, receipt],
            )
          }
        />
      ) : null}
      {receipts.length ? (
        <aside className="panel">
          <h2>Recorded references</h2>
          <p>
            Use these references in the next step. The records remain in your
            workspace after this page is closed.
          </p>
          <ul>
            {receipts.map((receipt) => (
              <li key={receipt.id}>
                {receipt.title}: <code>{receipt.id}</code>
              </li>
            ))}
          </ul>
        </aside>
      ) : null}
      <LifecycleRecords types={recordTypes[stage]} revision={receipts.length} />
    </section>
  );
}
