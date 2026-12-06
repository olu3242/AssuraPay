'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { scopedGet, scopedRequest } from './scoped-fetch';
type Role = {
  role: string;
  title: string;
  rationale: string;
  permissionKeys: string[];
};
export function AccessAdministration() {
  const [roles, setRoles] = useState<Role[]>([]),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    void scopedGet<Role[]>('/api/v1/roles').then((result) => {
      if (result.kind === 'ok') setRoles(result.value);
    });
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>, path: string) {
    event.preventDefault();
    setBusy(true);
    const fields = new FormData(event.currentTarget);
    try {
      const body = Object.fromEntries(
        [...fields.entries()].filter(([, value]) => value !== ''),
      );
      const result = await scopedRequest(path, {
        body,
        idempotencyKey: crypto.randomUUID(),
      });
      setMessage(
        result.kind === 'ok'
          ? 'The canonical service recorded the change.'
          : result.kind === 'error'
            ? result.detail
            : 'Your active role cannot perform this change.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card">
      <h2>Organization profile & access</h2>
      <p>
        These forms call the existing organization and permission services.
        Assigning a role never adds workspace membership or overrides
        segregation of duties.
      </p>
      <details>
        <summary>Register an organization profile</summary>
        <form
          className="config-editor"
          onSubmit={(event) => void submit(event, '/api/v1/organizations')}
        >
          {[
            ['legalName', 'Legal name'],
            ['tradingName', 'Trading name'],
            ['organizationType', 'Organization type'],
            ['industry', 'Industry'],
            ['businessSize', 'Business size'],
            ['countryCode', 'Country code'],
            ['registeredAddress', 'Registered address'],
          ].map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                name={key}
                required={key !== 'tradingName'}
                maxLength={key === 'countryCode' ? 2 : 300}
              />
            </label>
          ))}
          <button disabled={busy}>Register profile</button>
        </form>
      </details>
      <details>
        <summary>Assign a governed role</summary>
        <form
          className="config-editor"
          onSubmit={(event) => void submit(event, '/api/v1/roles/assignments')}
        >
          <label>
            Existing member identity reference
            <input name="userId" required />
          </label>
          <label>
            Role
            <select name="role" required defaultValue="">
              <option value="" disabled>
                Choose an authorized role
              </option>
              {roles.map((role) => (
                <option key={role.role} value={role.role}>
                  {role.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Effective from
            <input name="effectiveFrom" type="date" />
          </label>
          <label>
            Effective until
            <input name="effectiveTo" type="date" />
          </label>
          <button disabled={busy || !roles.length}>Assign role</button>
        </form>
        {roles.map((role) => (
          <details key={role.role}>
            <summary>{role.title}</summary>
            <p>{role.rationale}</p>
            <p>{role.permissionKeys.join(', ')}</p>
          </details>
        ))}
      </details>
      <p role="status">{message}</p>
    </section>
  );
}
