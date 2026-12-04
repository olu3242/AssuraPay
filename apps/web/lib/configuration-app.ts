import type { RequestContext } from '@assurapay/shared';
import { ContractAuthoringEngine } from '@assurapay/agreement-creation';
import { trustStore } from './persistence';
import { ConfigurationService, configuredFlow } from './product-configuration';
export const configurations = new ConfigurationService(
  trustStore,
  async (context, version, store) => {
    if (version.kind === 'agreement') {
      const authoring = new ContractAuthoringEngine(store);
      const value = version.payload;
      const template = await authoring.createTemplateVersion(context, {
        templateKey: String(value.templateKey),
        content: String(value.content),
        variableSchema: (value.requiredVariables as string[]).map((key) => ({
          key,
          required: true,
        })),
      });
      await authoring.publishTemplate(context, template.id);
    }
  },
);
export async function ensureConfiguredFlows(context: RequestContext) {
  const { flowRegistry } = await import('./flow-app');
  const transitions = await trustStore.list<{
    workspaceId: string;
    versionId: string;
    to: string;
  }>('configurationTransitions');
  const versions = (await configurations.list(context)).filter(
    (version) =>
      version.kind === 'workflow' &&
      transitions.some(
        (row) =>
          row.workspaceId === context.activeWorkspaceId &&
          row.versionId === version.id &&
          row.to === 'PUBLISHED',
      ),
  );
  for (const version of versions) {
    const definition = configuredFlow(version);
    try {
      flowRegistry.get(definition.id, definition.version);
    } catch {
      flowRegistry.register(definition);
    }
  }
  return [
    'COMMERCIAL_COMMITMENT_FLOW',
    ...(await configurations.effective(context, 'workflow')).map(
      (version) => configuredFlow(version).id,
    ),
  ];
}
