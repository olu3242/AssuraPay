import { randomUUID, createHmac } from 'node:crypto';
import { configurationId } from './product-configuration';
import { withMarketing } from './marketing-app';
import { trustStore } from './persistence';
export async function recordServerConversion(
  event: 'registration_complete' | 'onboarding_complete' | 'first_agreement',
  consented: boolean,
  deduplicationScope?: string,
) {
  if (!consented) return;
  try {
    await withMarketing(async () => {
      const id = deduplicationScope
        ? configurationId(
            createHmac('sha256', process.env.MARKETING_FORM_SECRET!)
              .update(`${event}:${deduplicationScope}`)
              .digest('hex'),
          )
        : randomUUID();
      if (
        (await trustStore.list<{ id: string }>('conversionEvents')).some(
          (row) => row.id === id,
        )
      )
        return;
      await trustStore.append('conversionEvents', {
        id,
        tenantId: process.env.MARKETING_TENANT_ID,
        workspaceId: process.env.MARKETING_WORKSPACE_ID,
        event,
        path: '/start',
        createdAt: new Date().toISOString(),
      });
    });
  } catch {
    console.warn(
      JSON.stringify({
        component: 'conversion',
        event: 'measurement-unavailable',
        code: 'CONVERSION_CONFIGURATION_OR_STORAGE_UNAVAILABLE',
      }),
    );
  }
}
