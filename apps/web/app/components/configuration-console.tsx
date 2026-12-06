'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { scopedGet, scopedRequest } from './scoped-fetch';
import { AccessAdministration } from './access-administration';
import { BusinessIcon } from './business-icon';
import { CONFIGURATION_ICONS } from '../../lib/iconography';
import { StatusBadge } from './status-badge';
import { CONTEXTUAL_AGENTS, INDUSTRY_TEMPLATES } from '../../lib/product-model';
const examples: Record<string, Record<string, unknown>> = {
  organization: {
    businessName: '',
    industry: 'equipment',
    departments: ['Operations', 'Finance'],
    defaultCurrency: 'NGN',
  },
  brand: {
    persona: 'buyer',
    primary: '#1D4ED8',
    hover: '#1E40AF',
    soft: '#DBEAFE',
  },
  layout: {
    objectType: 'contracts',
    fields: ['title', 'status', 'contractNumber'],
    relatedLists: ['performance-blueprints'],
    tabs: ['Details', 'Related', 'Documents', 'Activity', 'Audit'],
  },
  agreement: {
    templateKey: 'equipment-procurement',
    content:
      'Delivery expectations, evidence requirements, acceptance and payment terms.',
    requiredVariables: ['supplier', 'buyer', 'deliveryDate'],
  },
  performance: {
    industry: 'equipment',
    milestones: [
      {
        title: 'Delivery inspection',
        evidence: ['Delivery note'],
        acceptanceCriteria: ['Equipment matches the agreed specification'],
      },
    ],
  },
  workflow: {
    name: 'Equipment delivery',
    stepTitles: {
      evidence: 'Delivery evidence',
      validation: 'Delivery inspection',
    },
    deadlineHours: 48,
    escalationRole: 'REVIEWER',
  },
  finance: {
    currency: 'NGN',
    retentionPercent: 10,
    requiredApprovals: 2,
    minAmountMinor: 0,
    maxAmountMinor: 5000000000,
    refundIndependentApproval: true,
  },
  agent: {
    agentId: 'atlas',
    enabled: true,
    autonomy: 'PROPOSE_ONLY',
    maxCostMinor: 0,
    maxRequestsPerMinute: 10,
    knowledgeReferences: [],
  },
  integration: {
    provider: 'paystack',
    credentialReference: 'PAYSTACK_SECRET_KEY',
    mode: 'sandbox',
    livePaymentsEnabled: false,
  },
};
const names: Record<string, string> = {
  organization: 'Organization Manager',
  brand: 'Brand Management',
  layout: 'Object Manager',
  agreement: 'Agreement Studio',
  performance: 'Performance Studio',
  workflow: 'Workflow Studio',
  finance: 'Financial Configuration',
  agent: 'Agent Control Center',
  integration: 'Integration Center',
};
const options: Record<string, string[]> = {
  industry: ['equipment', 'construction', 'power', 'trade'],
  persona: [
    'buyer',
    'seller',
    'enterprise',
    'finance',
    'verifier',
    'disputes',
    'compliance',
    'admin',
  ],
  currency: ['NGN'],
  defaultCurrency: ['NGN'],
  agentId: CONTEXTUAL_AGENTS.map((row) => row.id),
  autonomy: ['PROPOSE_ONLY'],
  provider: ['supabase', 'paystack', 'resend', 'institutional'],
  mode: ['sandbox'],
  credentialReference: [
    'SUPABASE_PUBLISHABLE_KEY',
    'PAYSTACK_SECRET_KEY',
    'RESEND_API_KEY',
    'INSTITUTIONAL_CREDENTIAL_REFERENCE',
  ],
  escalationRole: ['RELEASE_APPROVER', 'WORKSPACE_ADMIN', 'REVIEWER'],
};
function title(key: string) {
  return key.replace(/([A-Z])/g, ' $1').replaceAll('_', ' ');
}
function Editor({
  value,
  onChange,
  prefix = 'config',
}: {
  value: Record<string, unknown>;
  onChange: (value: Record<string, unknown>) => void;
  prefix?: string;
}) {
  return (
    <>
      {Object.entries(value).map(([key, field]) => {
        const id = `${prefix}-${key}`;
        const update = (next: unknown) => onChange({ ...value, [key]: next });
        if (
          Array.isArray(field) &&
          field.length > 0 &&
          typeof field[0] === 'object'
        )
          return (
            <fieldset key={key}>
              <legend>{title(key)}</legend>
              {field.map((row, index) => (
                <Editor
                  key={index}
                  value={row}
                  prefix={`${id}-${index}`}
                  onChange={(next) =>
                    update(
                      field.map((old, position) =>
                        position === index ? next : old,
                      ),
                    )
                  }
                />
              ))}
              <button
                type="button"
                onClick={() => update([...field, structuredClone(field[0])])}
              >
                Add {title(key)}
              </button>
            </fieldset>
          );
        if (field && typeof field === 'object' && !Array.isArray(field))
          return (
            <fieldset key={key}>
              <legend>{title(key)}</legend>
              <Editor
                value={field as Record<string, unknown>}
                prefix={id}
                onChange={update}
              />
            </fieldset>
          );
        return (
          <label key={key} htmlFor={id}>
            {title(key)}
            {Array.isArray(field) ? (
              <textarea
                id={id}
                value={field.join('\n')}
                onChange={(event) =>
                  update(
                    event.target.value
                      .split('\n')
                      .map((item) => item.trim())
                      .filter(Boolean),
                  )
                }
              />
            ) : typeof field === 'boolean' ? (
              <input
                id={id}
                type="checkbox"
                checked={field}
                disabled={
                  key === 'livePaymentsEnabled' ||
                  key === 'refundIndependentApproval'
                }
                onChange={(event) => update(event.target.checked)}
              />
            ) : options[key] ? (
              <select
                id={id}
                value={String(field)}
                onChange={(event) => update(event.target.value)}
              >
                {options[key].map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            ) : key === 'content' ? (
              <textarea
                id={id}
                required
                maxLength={50000}
                value={String(field)}
                onChange={(event) => update(event.target.value)}
              />
            ) : (
              <input
                id={id}
                type={
                  typeof field === 'number'
                    ? 'number'
                    : key === 'primary' || key === 'hover' || key === 'soft'
                      ? 'color'
                      : 'text'
                }
                required
                value={String(field)}
                onChange={(event) =>
                  update(
                    typeof field === 'number'
                      ? Number(event.target.value)
                      : event.target.value,
                  )
                }
              />
            )}
          </label>
        );
      })}
    </>
  );
}
type Version = {
  id: string;
  kind: string;
  name: string;
  state: string;
  contentHash: string;
  createdAt: string;
  payload: Record<string, unknown>;
};
const steps = [
  'DRAFT',
  'VALIDATED',
  'SIMULATED',
  'REVIEW',
  'APPROVED',
  'PUBLISHED',
  'MONITORED',
  'SUPERSEDED',
];
const actions = [
  'validate',
  'simulate',
  'review',
  'approve',
  'publish',
  'monitor',
  'supersede',
];
export function ConfigurationConsole() {
  const [kind, setKind] = useState('organization'),
    [payload, setPayload] = useState(examples.organization),
    [name, setName] = useState(''),
    [baseVersionId, setBase] = useState(''),
    [versions, setVersions] = useState<Version[]>([]),
    [status, setStatus] = useState('Loading configuration…'),
    [busy, setBusy] = useState(false),
    [health, setHealth] = useState<unknown>(),
    [simulation, setSimulation] = useState<{
      affectedArea: string;
      impact: string[];
      mandatorySafeguards: string[];
    }>(),
    [effectiveFrom, setEffectiveFrom] = useState(''),
    [effectiveTo, setEffectiveTo] = useState(''),
    [catalog, setCatalog] = useState<{
      alerts: {
        id: string;
        flowId: string;
        stepId: string;
        role: string;
        status: string;
      }[];
      objects: { id: string; title: string }[];
      workflowSteps: { id: string; title: string; dependencies: string[] }[];
    }>();
  async function load() {
    const result = await scopedGet<Version[]>('/api/v1/configurations');
    if (result.kind === 'ok') {
      setVersions(result.value);
      setStatus((current) =>
        current === 'Loading configuration…' ? '' : current,
      );
    } else
      setStatus(
        result.kind === 'signed-out'
          ? 'Sign in to manage configuration.'
          : result.kind === 'forbidden'
            ? 'Your role does not permit configuration access.'
            : 'Configuration could not be loaded.',
      );
  }
  useEffect(() => {
    void load();
    void scopedGet<NonNullable<typeof catalog>>(
      '/api/v1/configuration-catalog',
    ).then((result) => {
      if (result.kind === 'ok') setCatalog(result.value);
    });
  }, []);
  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const result = await scopedRequest('/api/v1/configurations', {
      idempotencyKey: crypto.randomUUID(),
      body: {
        kind,
        name,
        payload,
        ...(effectiveFrom
          ? { effectiveFrom: new Date(effectiveFrom).toISOString() }
          : {}),
        ...(effectiveTo
          ? { effectiveTo: new Date(effectiveTo).toISOString() }
          : {}),
        ...(baseVersionId ? { baseVersionId } : {}),
      },
    });
    setStatus(
      result.kind === 'ok'
        ? 'Draft recorded. Validate and simulate it before review.'
        : result.kind === 'error'
          ? result.detail
          : 'Configuration was refused.',
    );
    if (result.kind === 'ok') await load();
    setBusy(false);
  }
  async function transition(version: Version) {
    setBusy(true);
    const action = actions[steps.indexOf(version.state)];
    const result = await scopedRequest<{
      simulation?: NonNullable<typeof simulation>;
    }>(`/api/v1/configurations/${version.id}/${action}`, {
      idempotencyKey: crypto.randomUUID(),
      body: {},
    });
    if (result.kind === 'ok' && result.value.simulation)
      setSimulation(result.value.simulation);
    setStatus(
      result.kind === 'ok'
        ? `${version.name}: ${steps[steps.indexOf(version.state) + 1]}`
        : result.kind === 'error'
          ? result.detail
          : 'Transition refused. Approval requires a different authorized actor.',
    );
    await load();
    setBusy(false);
  }
  return (
    <section>
      <div className="product-status">
        Configuration changes presentation and business policy within mandatory
        controls. Historical versions remain immutable. Approval requires an
        independent actor. Monetary values are integer kobo; these defaults are
        illustrative until reviewed and published.
      </div>
      <div className="config-grid">
        <nav className="config-menu" aria-label="Configuration areas">
          {Object.entries(names).map(([key, label]) => (
            <button
              key={key}
              aria-current={kind === key ? 'true' : undefined}
              onClick={() => {
                setKind(key);
                setPayload(structuredClone(examples[key]));
                setBase('');
              }}
            >
              <BusinessIcon
                name={
                  CONFIGURATION_ICONS[key as keyof typeof CONFIGURATION_ICONS]
                }
                size="sm"
              />
              {label}
            </button>
          ))}
          <a href="/start">Identity, roles & delegation</a>
          <a href="/conversions">Conversion reporting</a>
          <a href="/settlement-assurance">
            Funding, reservations & financial terms
          </a>
          <a href="/approvals">Canonical approvals inbox</a>
          <a href="/providers">Provider sandbox</a>
        </nav>
        <div>
          <h2 className="icon-heading">
            <BusinessIcon
              name={
                CONFIGURATION_ICONS[kind as keyof typeof CONFIGURATION_ICONS]
              }
            />
            {names[kind]}
          </h2>
          {kind === 'organization' ? <AccessAdministration /> : null}
          {kind === 'performance' ? (
            <div className="product-toolbar">
              {INDUSTRY_TEMPLATES.map((template) => (
                <button
                  type="button"
                  key={template.id}
                  onClick={() => {
                    setPayload({
                      industry: template.id,
                      milestones: template.milestones.map((title) => ({
                        title,
                        evidence: [...template.evidence],
                        acceptanceCriteria: [
                          'Verified contractual requirements are satisfied',
                        ],
                      })),
                    });
                    setName(template.name);
                  }}
                >
                  Use {template.name}
                </button>
              ))}
            </div>
          ) : null}
          {kind === 'workflow' ? (
            <p>
              The workflow preserves the canonical agreement-to-reconciliation
              event gates. Titles and review deadlines can be configured;
              protected decisions remain with authorized actors.
            </p>
          ) : null}
          {kind === 'integration' ? (
            <>
              <p>
                Store credential references here. Actual secret values belong in
                the server secret store.
              </p>
              <button
                type="button"
                onClick={() =>
                  void scopedGet('/api/v1/providers/status').then((result) =>
                    setHealth(
                      result.kind === 'ok'
                        ? result.value
                        : { status: 'Unavailable or unauthorized' },
                    ),
                  )
                }
              >
                Check integration configuration
              </button>
              {health ? <pre>{JSON.stringify(health, null, 2)}</pre> : null}
            </>
          ) : null}
          <form className="config-editor" onSubmit={create}>
            <label>
              Version name
              <input
                required
                maxLength={200}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label>
              Inherit from a published version
              <select
                value={baseVersionId}
                onChange={(event) => {
                  setBase(event.target.value);
                  const base = versions.find(
                    (version) => version.id === event.target.value,
                  );
                  if (base) setPayload(structuredClone(base.payload));
                }}
              >
                <option value="">Start a new configuration</option>
                {versions
                  .filter(
                    (version) =>
                      version.kind === kind &&
                      ['PUBLISHED', 'MONITORED', 'SUPERSEDED'].includes(
                        version.state,
                      ),
                  )
                  .map((version) => (
                    <option key={version.id} value={version.id}>
                      {version.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Effective from
              <input
                type="datetime-local"
                value={effectiveFrom}
                onChange={(event) => setEffectiveFrom(event.target.value)}
              />
            </label>
            <label>
              Effective until
              <input
                type="datetime-local"
                value={effectiveTo}
                onChange={(event) => setEffectiveTo(event.target.value)}
              />
            </label>
            {kind === 'workflow' && catalog ? (
              <ol className="workflow-studio">
                {catalog.workflowSteps.map((step, index) => (
                  <li key={step.id}>
                    <span>{index + 1}</span>
                    <label>
                      {step.title}
                      <input
                        value={String(
                          (payload.stepTitles as Record<string, string>)[
                            step.id
                          ] ?? step.title,
                        )}
                        onChange={(event) =>
                          setPayload({
                            ...payload,
                            stepTitles: {
                              ...(payload.stepTitles as object),
                              [step.id]: event.target.value,
                            },
                          })
                        }
                      />
                    </label>
                    <small>
                      {step.dependencies.length
                        ? `After ${step.dependencies.join(', ')}`
                        : 'Start of governed journey'}
                    </small>
                  </li>
                ))}
              </ol>
            ) : null}
            <Editor value={payload} onChange={setPayload} />
            <button className="button button--primary" disabled={busy}>
              <BusinessIcon
                name={busy ? 'processing' : 'draft'}
                size="sm"
                className={busy ? 'icon-processing' : undefined}
              />{' '}
              Save draft version
            </button>
          </form>
          <p role="status">{status}</p>
          {simulation ? (
            <section className="card">
              <h3>Simulation: {simulation.affectedArea}</h3>
              <p>
                Illustrative impact only. No financial instruction was sent.
              </p>
              <ul>
                {simulation.impact.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p>
                Required safeguards: {simulation.mandatorySafeguards.join(', ')}
                .
              </p>
            </section>
          ) : null}
          <h2>Deadline monitoring</h2>
          {catalog?.alerts?.length ? (
            <ul>
              {catalog.alerts.map((alert) => (
                <li key={alert.id}>
                  <a href="/workflow-intelligence">Flow {alert.flowId}</a> ·{' '}
                  {alert.stepId} · {alert.role} · {alert.status}
                </li>
              ))}
            </ul>
          ) : (
            <p>No configured deadline alert is currently recorded.</p>
          )}
          <h2>Version history & change governance</h2>
          {versions
            .filter((version) => version.kind === kind)
            .map((version) => (
              <article className="configuration-record" key={version.id}>
                <h3>{version.name}</h3>
                <p>
                  <StatusBadge status={version.state} /> ·{' '}
                  {new Date(version.createdAt).toLocaleString()}
                </p>
                <small>Content hash: {version.contentHash.slice(0, 16)}…</small>
                <nav>
                  {version.state !== 'SUPERSEDED' ? (
                    <button
                      disabled={busy}
                      onClick={() => void transition(version)}
                    >
                      {actions[steps.indexOf(version.state)]}
                    </button>
                  ) : null}
                  <button
                    onClick={() => {
                      setBase(
                        ['PUBLISHED', 'MONITORED', 'SUPERSEDED'].includes(
                          version.state,
                        )
                          ? version.id
                          : '',
                      );
                      setPayload(structuredClone(version.payload));
                      setName(`${version.name} revision`);
                    }}
                  >
                    Prepare governed revision
                  </button>
                </nav>
              </article>
            ))}
        </div>
      </div>
    </section>
  );
}
