'use client';
import { useEffect, useState, type FormEvent } from 'react';
export function LeadForm() {
  const [token, setToken] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [intent, setIntent] = useState('pilot'),
    [segment, setSegment] = useState('buyer');
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    if (
      ['pilot', 'demo', 'briefing', 'contact'].includes(
        query.get('intent') ?? '',
      )
    )
      setIntent(query.get('intent')!);
    if (
      ['buyer', 'seller', 'enterprise', 'institution', 'finance'].includes(
        query.get('segment') ?? '',
      )
    )
      setSegment(query.get('segment')!);
    void fetch('/api/public/lead-form', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok)
          throw new Error(
            'Enquiries are temporarily unavailable. Please try again later.',
          );
        const data = await response.json();
        setToken(data.token);
      })
      .catch((error) => setMessage(error.message));
  }, []);
  function analyticsConsent() {
    try {
      return localStorage.getItem('assurapay-conversion-consent') === 'true';
    } catch {
      return false;
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/public/leads', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          token,
          analyticsConsent: analyticsConsent(),
          name: form.get('name'),
          email: form.get('email'),
          organization: form.get('organization'),
          intent,
          segment,
          message: form.get('message'),
          website: form.get('website'),
          consent: form.get('consent') === 'on',
        }),
      });
      if (!response.ok)
        throw new Error(
          'Your request could not be recorded. Check the form and try again.',
        );
      setMessage(
        'Your request has been recorded for qualification. This does not activate a payment account.',
      );
      setToken('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="lead-form">
      <p className="eyebrow">Let’s talk about your business</p>
      <h1>Start with a conversation.</h1>
      <p>
        Tell us what you need. We’ll review pilot access, available integrations
        and the right next step.
      </p>
      <form onSubmit={submit}>
        <label>
          Your name
          <input
            name="name"
            autoComplete="name"
            required
            minLength={2}
            maxLength={100}
          />
        </label>
        <label>
          Work email
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
          />
        </label>
        <label>
          Business or organization
          <input
            name="organization"
            autoComplete="organization"
            required
            minLength={2}
            maxLength={160}
          />
        </label>
        <label>
          I’m interested in
          <select
            value={intent}
            onChange={(event) => setIntent(event.target.value)}
          >
            <option value="pilot">Pilot access</option>
            <option value="demo">An enterprise demo</option>
            <option value="briefing">An institutional briefing</option>
            <option value="contact">Talking to sales</option>
          </select>
        </label>
        <label>
          My team
          <select
            value={segment}
            onChange={(event) => setSegment(event.target.value)}
          >
            {['buyer', 'seller', 'enterprise', 'institution', 'finance'].map(
              (value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ),
            )}
          </select>
        </label>
        <label>
          What would you like to achieve?
          <textarea name="message" rows={4} maxLength={2000} />
        </label>
        <label className="lead-honeypot" aria-hidden="true">
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
        <label>
          <input type="checkbox" name="consent" required />I agree to AssuraPay
          recording this enquiry and contacting me about it. My information will
          be used for qualification and follow-up.
        </label>
        <button className="button button--primary" disabled={!token || busy}>
          {busy ? 'Recording request…' : 'Send request'}
        </button>
        <p role="status">{message}</p>
        <p className="conversion-note">
          No card details, financial records or agreement documents are needed
          for this enquiry.
        </p>
      </form>
    </section>
  );
}
