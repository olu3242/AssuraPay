'use client';
import { useEffect, useState } from 'react';
import { scopedGet } from './scoped-fetch';
import { BusinessIcon } from './business-icon';
export function LookupInput({
  id,
  value,
  onChange,
  required,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const [rows, setRows] = useState<
    { id: string; title: string; type: string }[]
  >([]);
  useEffect(() => {
    if (value.length < 2) {
      setRows([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void scopedGet<typeof rows>(
        `/api/v1/search?q=${encodeURIComponent(value)}`,
      ).then((result) => {
        if (!cancelled && result.kind === 'ok') setRows(result.value);
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value]);
  return (
    <div className="icon-input">
      <BusinessIcon name="search" size="sm" />
      <input
        id={id}
        required={required}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        list={`${id}-options`}
        autoComplete="off"
      />
      <datalist id={`${id}-options`}>
        {rows.map((row) => (
          <option key={row.id} value={row.id}>
            {row.type}: {row.title}
          </option>
        ))}
      </datalist>
    </div>
  );
}
