'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { userFacingServiceError } from '../../lib/service-errors';

export function PasswordRecoveryConsole({ reset }: { reset: boolean }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [tokenHash, setTokenHash] = useState('');
  const fragmentHandled = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!reset) return;
    const consumeFragment = () => {
      if (!window.location.hash && fragmentHandled.current) return;
      fragmentHandled.current = true;
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      setMessage(''); setError('');
      const token = fragment.get('token_hash');
      if (fragment.get('type') === 'recovery' && token && /^[A-Za-z0-9_-]{32,256}$/.test(token)) setTokenHash(token);
      else { setTokenHash(''); setError('This recovery link is invalid or expired. Request a new link.'); }
    };
    consumeFragment(); window.addEventListener('hashchange', consumeFragment);
    return () => window.removeEventListener('hashchange', consumeFragment);
  }, [reset]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage('');
    if (reset && password !== confirmation) { setError('The passwords do not match.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/v1/auth/' + (reset ? 'reset-password' : 'recover'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reset ? { tokenHash, password } : { email }), cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) { setError(userFacingServiceError(result.error ?? result.code) + (reset ? ' Request a new recovery link to try again.' : '')); return; }
      setMessage(reset ? 'Password changed. Sign in with your new password. Previous AssuraPay sessions have been revoked.' : result.message);
    } catch { setError('Account services are temporarily unavailable. Please try again.'); }
    finally { if (reset) { setTokenHash(''); setPassword(''); setConfirmation(''); } setBusy(false); }
  }
  return <main className="shell" data-testid="password-recovery-console">
    <p className="eyebrow">ACCOUNT SECURITY</p><h1>{reset ? 'Choose a new password' : 'Recover your account'}</h1>
    <section className="panel">
      {!message && (!reset || tokenHash) ? <form onSubmit={submit}>
        {reset ? <>
          <label htmlFor="new-password">New password (at least 12 characters)</label>
          <input id="new-password" data-testid="recovery-password" type="password" autoComplete="new-password" minLength={12} maxLength={4096} required value={password} onChange={event => setPassword(event.target.value)} />
          <label htmlFor="confirm-password">Confirm new password</label>
          <input id="confirm-password" data-testid="recovery-confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={4096} required value={confirmation} onChange={event => setConfirmation(event.target.value)} />
        </> : <><label htmlFor="recovery-email">Email</label><input id="recovery-email" data-testid="recovery-email" type="email" autoComplete="email" maxLength={254} required value={email} onChange={event => setEmail(event.target.value)} /></>}
        <button className="button button--primary" data-testid="recovery-submit" disabled={busy} type="submit">{busy ? 'Please wait…' : reset ? 'Change password' : 'Send recovery email'}</button>
      </form> : null}
      {error ? <p role="alert" data-testid="recovery-error">{error}</p> : null}
      {message ? <p role="status" data-testid="recovery-success">{message}</p> : null}
      <p><Link href="/auth/sign-in">Return to sign in</Link>{reset ? <> · <Link href="/auth/forgot-password">Request a new recovery link</Link></> : null}</p>
    </section>
  </main>;
}
