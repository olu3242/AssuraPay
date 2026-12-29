/** Creating tracking requires the same actual execution action key and enough reads to identify
 * the entire binding. This is not a financial authority and grants no new role. */
export const COMMERCIAL_TRACKING_KEYS = [
  'executions:create',
  'executions:read',
  'contracts:read',
  'performance-blueprints:read',
  'milestones:read',
  'execution-workspaces:read',
] as const;
export const mayStartCommercialTracking = (held: ReadonlySet<string>) =>
  COMMERCIAL_TRACKING_KEYS.every((key) => held.has(key));
