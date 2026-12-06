import { describe, expect, it } from 'vitest';
import { renderTemplate } from './templates';
describe('marketing notification privacy', () => {
  it('requires a reference and keeps contact details inside the authorized work queue', () => {
    expect(() => renderTemplate('lead-received', {})).toThrow(
      'NOTIFICATION_TEMPLATE_INVALID',
    );
    const rendered = renderTemplate('lead-received', {
      leadReference: 'lead-123',
    });
    expect(rendered.body).toContain('lead-123');
    expect(rendered.body).not.toContain('@');
    expect(rendered.body).toContain('Sign in');
  });
});
