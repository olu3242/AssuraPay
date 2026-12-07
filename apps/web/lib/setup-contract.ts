/** Public setup DTOs contain references and configuration status, never credential values. */
export const SETUP_SECTIONS = [
  'home',
  'company',
  'users',
  'security',
  'integrations',
  'configuration',
  'audit',
] as const;
export type SetupSection = (typeof SETUP_SECTIONS)[number];

export type SetupAccess = {
  platformAdministrator: boolean;
  activeWorkspace: { id: string; name: string; tenantId: string } | null;
  permissions: string[];
};

export type SetupUsers = {
  members: {
    userId: string;
    displayName: string;
    status: string;
    roles: string[];
    permissionCount: number;
  }[];
};

export type SetupAudit = {
  events: {
    id: string;
    eventType: string;
    actorId: string;
    aggregateType: string;
    aggregateId: string;
    createdAt: string;
  }[];
};

export type CredentialStatus = {
  name: string;
  label: string;
  purpose: string;
  classification: 'secret' | 'public' | 'configuration';
  required: boolean;
  status: 'configured' | 'missing' | 'invalid';
};

export type PlatformSetupStatus = {
  environment: 'Preview' | 'Development' | 'Production';
  approvedSupabaseProject: string;
  livePaymentsEnabled: false;
  credentialGroups: {
    id: string;
    title: string;
    description: string;
    credentials: CredentialStatus[];
  }[];
  checks: { id: string; label: string; ready: boolean; code: string }[];
  secretStore: { label: string; url: string };
  authorizationBoundary: string;
};
