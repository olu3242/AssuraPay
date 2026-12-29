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
import {
  FieldProofCapture,
  FieldProofReview,
  FieldProofPolicyEditor,
} from './field-proof-controls';
import Link from 'next/link';
import type { CommercialJourney } from '../../lib/commercial-journey';
import { journeyReferenceOptions } from '../../lib/commercial-journey-stages';
import type { ScopedResult } from './scoped-fetch';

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
  suggestions,
}: {
  fields: ActionField[];
  values: Values;
  onChange: (next: Values) => void;
  prefix: string;
  suggestions?: (field: string) => { id: string; label: string }[];
}) {
  return (
    <>
      {fields.map((field) => {
        const id = `${prefix}-${field.key}`;
        const linked = suggestions?.(field.key) ?? [];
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
            {linked.length > 0 && (
              <label className="journey-reference">
                Select a linked {field.label.toLowerCase()}
                <select
                  value={
                    linked.some((record) => record.id === values[field.key])
                      ? String(values[field.key])
                      : ''
                  }
                  onChange={(event) => update(event.target.value)}
                >
                  <option value="">Choose from this commitment…</option>
                  {linked.map((record) => (
                    <option key={record.id} value={record.id}>
                      {record.label}
                    </option>
                  ))}
                </select>
              </label>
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
  journey,
}: {
  action: LifecycleAction;
  journey?: CommercialJourney;
  onReceipt: (receipt: { title: string; id: string }) => void;
}) {
  const [values, setValues] = useState<Values>(() => ({
    ...initial(action.fields),
    ...(journey && action.fields.some((field) => field.key === 'contractId')
      ? { contractId: journey.contract.id }
      : {}),
  }));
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
          suggestions={
            journey
              ? (field) => journeyReferenceOptions(journey, action, field)
              : undefined
          }
          onChange={(next) => {
            setValues(next);
            key.current = undefined;
            setReviewed(false);
          }}
        />
      </fieldset>
      {action.id === 'require-evidence' && (
        <FieldProofPolicyEditor
          onPolicy={(description) => {
            setValues((current) => ({
              ...current,
              kind: 'DELIVERY_PHOTO_GEO_V1',
              description,
              mandatory: true,
            }));
            key.current = undefined;
          }}
        />
      )}
      {action.id === 'submit-evidence' && (
        <FieldProofCapture
          onReceipt={(choice, file) => {
            setValues((current) => ({
              ...current,
              workItemId: choice.workItemId,
              deliverableId: choice.deliverableId,
              files: [
                ...(current.workItemId === choice.workItemId &&
                current.deliverableId === choice.deliverableId &&
                Array.isArray(current.files)
                  ? (current.files as Values[]).filter(
                      (row) => row.requirementId !== file.requirementId,
                    )
                  : []),
                file,
              ],
            }));
            key.current = undefined;
          }}
        />
      )}
      {action.id === 'verify-evidence' && (
        <FieldProofReview packageId={String(values.id ?? '')} />
      )}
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

export function LifecycleConsole({
  stage,
  contractId,
}: {
  stage: LifecycleStage;
  contractId?: string;
}) {
  const [context, setContext] = useState<ScopedResult<CommercialJourney>>();
  const [receipts, setReceipts] = useState<{ title: string; id: string }[]>([]);
  useEffect(() => {
    let current = true;
    if (contractId)
      void scopedGet<CommercialJourney>(
        `/api/v1/contracts/${encodeURIComponent(contractId)}/journey`,
      ).then((result) => {
        if (current) setContext(result);
      });
    return () => {
      current = false;
    };
  }, [contractId, receipts.length]);
  const journey =
    context?.kind === 'ok' && context.value.contract.id === contractId
      ? context.value
      : undefined;
  const actions = LIFECYCLE_ACTIONS.filter(
    (action) =>
      action.stage === stage &&
      (!contractId ||
        (action.id !== 'create-contract' &&
          journey?.availableActions.includes(action.id))),
  );
  const [selected, setSelected] = useState('');
  const active = actions.find((action) => action.id === selected) ?? actions[0];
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
      {contractId && (
        <section className="card journey-heading">
          <Link
            href={`/commercial-journey?contract=${encodeURIComponent(contractId)}`}
          >
            Return to commercial journey
          </Link>
          {!context ? (
            <p role="status">Loading commitment context…</p>
          ) : journey ? (
            <>
              <h2>{journey.contract.label}</h2>
              <p>
                Choose an authorized action and select linked references from
                this commitment. The engine still validates every submission.
              </p>
            </>
          ) : (
            <p role="alert">
              This commitment context is unavailable or restricted. Return to
              the journey or open the unfiltered workspace.
            </p>
          )}
          {journey && !actions.length && (
            <p>
              No actions in this stage are available with your current
              permissions.
            </p>
          )}
        </section>
      )}
      <label htmlFor={`stage-${stage}`}>Choose the next action</label>
      <select
        id={`stage-${stage}`}
        value={active?.id ?? ''}
        disabled={!actions.length}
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
          key={`${active.id}:${journey?.contract.id ?? 'standalone'}`}
          action={active}
          journey={journey}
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
      {!contractId && (
        <LifecycleRecords
          types={recordTypes[stage]}
          revision={receipts.length}
        />
      )}
    </section>
  );
}
