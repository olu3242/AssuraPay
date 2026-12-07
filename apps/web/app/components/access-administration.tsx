'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { scopedGet, scopedRequest } from './scoped-fetch';
import type { SetupUsers } from '../../lib/setup-contract';
type Role = {
  role: string;
  title: string;
  rationale: string;
  permissionKeys: string[];
};
export function AccessAdministration({
  members,
  showOrganizationForm = true,
  onChange,
}: {
  members?: SetupUsers['members'];
  showOrganizationForm?: boolean;
  onChange?: () => void;
} = {}) {
  const [roles, setRoles] = useState<Role[]>([]),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    void scopedGet<Role[]>('/api/v1/roles').then((result) => {
      if (result.kind === 'ok') setRoles(result.value);
      else
        setMessage(
          result.kind === 'forbidden'
            ? 'Your role does not permit access administration.'
            : 'The role catalog could not be loaded.',
        );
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
          ? 'Change saved.'
          : result.kind === 'error'
            ? result.detail
            : 'Your active role cannot perform this change.',
      );
      if (result.kind === 'ok') onChange?.();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card">
      <h2>
        {showOrganizationForm
          ? 'Organization profile & access'
          : 'Assign workspace access'}
      </h2>
      <p>
        Assign roles to active workspace members. Roles control permitted
        actions; workspace membership and required separation of duties remain
        enforced.
      </p>
      {showOrganizationForm ? (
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
      ) : null}
      <details>
        <summary>Assign a governed role</summary>
        <form
          className="config-editor"
          onSubmit={(event) => void submit(event, '/api/v1/roles/assignments')}
        >
          <label>
            {members
              ? 'Active workspace member'
              : 'Existing member identity reference'}
            {members ? (
              <select name="userId" required defaultValue="">
                <option value="" disabled>
                  Choose an active member
                </option>
                {members
                  .filter((member) => member.status === 'ACTIVE')
                  .map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.displayName}
                    </option>
                  ))}
              </select>
            ) : (
              <input name="userId" required />
            )}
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
          <button
            disabled={
              busy ||
              !roles.length ||
              Boolean(
                members &&
                !members.some((member) => member.status === 'ACTIVE'),
              )
            }
          >
            Assign role
          </button>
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
