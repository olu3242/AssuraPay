import React from 'react';
import { BusinessIcon } from './business-icon';
import { statusPresentation } from '../../lib/iconography';
export function StatusBadge({ status }: { status: string }) {
  const view = statusPresentation(status);
  return (
    <span className="status-badge" data-status-kind={view.kind} title={status}>
      <BusinessIcon
        name={view.icon}
        size="sm"
        className={view.kind === 'processing' ? 'icon-processing' : ''}
      />
      <span>{view.label}</span>
    </span>
  );
}
