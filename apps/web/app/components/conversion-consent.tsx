'use client';
import { useEffect, useState } from 'react';
export const CONVERSION_CONSENT_KEY = 'assurapay-conversion-consent';
export function ConversionConsent() {
  const [consented, setConsented] = useState(false);
  useEffect(() => {
    try {
      setConsented(localStorage.getItem(CONVERSION_CONSENT_KEY) === 'true');
    } catch {}
  }, []);
  useEffect(() => {
    if (!consented) return;
    let token = '';
    const event = (name: string, path = '/') => {
      if (!token) return;
      void fetch('/api/public/conversions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event: name, path, consent: true, token }),
        keepalive: true,
      }).catch(() => undefined);
    };
    void fetch('/api/public/lead-form', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : undefined))
      .then((body) => {
        token = body?.token ?? '';
        event('page_view');
      })
      .catch(() => undefined);
    const click = (incoming: MouseEvent) => {
      if ((incoming.target as Element).closest('a[href^="/contact"]'))
        event('cta_click');
      if (
        (incoming.target as Element).closest(
          'a[href^="/auth"],a[href="/start"]',
        )
      )
        event('registration_start', '/start');
    };
    document.addEventListener('click', click);
    return () => document.removeEventListener('click', click);
  }, [consented]);
  return (
    <label className="conversion-measurement">
      <input
        type="checkbox"
        checked={consented}
        onChange={(event) => {
          setConsented(event.target.checked);
          try {
            localStorage.setItem(
              CONVERSION_CONSENT_KEY,
              String(event.target.checked),
            );
          } catch {}
        }}
      />{' '}
      Allow anonymous product measurement. These events contain no contact,
      agreement or financial data.
    </label>
  );
}
