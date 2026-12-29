import type { RequestContext } from '@assurapay/shared';
import { requireActiveWorkspace } from '@assurapay/shared';
import { trustStore } from './persistence';
import { configurations } from './configuration-app';
import { RECORD_TYPES } from './record-reads';
import { CONTEXTUAL_AGENTS } from './product-model';
import type {
  CounterpartyInvitation,
  AgreementAcceptance,
} from '@assurapay/agreement-creation';
type Row = {
  id: string;
  workspaceId: string;
  tenantId?: string;
  status?: string;
  dueDate?: string;
  title?: string;
  matched?: boolean;
};
export type AdvisorySignal =
  | 'invitation-pending'
  | 'invitation-expired'
  | 'invitation-delivery-failed'
  | 'invitation-review'
  | 'deadline-overdue'
  | 'reconciliation-unmatched'
  | 'record-failed'
  | 'record-reversed'
  | 'record-requested'
  | 'record-pending'
  | 'record-submitted'
  | 'record-draft'
  | 'field-proof-review'
  | 'field-proof-recapture';

export type ContextualFinding = {
  agentId: string;
  recordId: string;
  title: string;
  reason: string;
  href: string;
  basis: string;
  signal: AdvisorySignal;
};

export async function contextualAssistance(
  context: RequestContext,
  permissions: readonly string[],
) {
  requireActiveWorkspace(context);
  const policies = await configurations.effective(context, 'agent');
  const sources: Record<string, string[]> = {
    atlas: ['contracts'],
    blueprint: ['performance-blueprints'],
    dod: ['definition-of-done-packages'],
    evidence: ['execution-workspaces'],
    validation: ['completion-certificates'],
    risk: ['contracts'],
    settlement: ['funding-commitments', 'payment-instructions'],
    analytics: ['reconciliation-records'],
    advisor: ['financial-entitlements'],
    coordinator: ['milestones', 'release-requests'],
  };
  const findings: ContextualFinding[] = [];

  if (permissions.includes('contracts:read')) {
    const invitations = (
      await trustStore.list<CounterpartyInvitation>('invitations')
    ).filter(
      (row) =>
        row.purpose === 'COUNTERPARTY' &&
        row.tenantId === context.tenantId &&
        row.workspaceId === context.activeWorkspaceId &&
        row.initiatorId === context.actorUserId,
    );
    const acceptances = await trustStore.list<AgreementAcceptance>(
      'agreementAcceptances',
    );
    const delivery = await trustStore.list<{
      subjectId: string;
      workspaceId: string;
      status: string;
    }>('notifications');
    for (const invitation of invitations.slice(0, 6)) {
      const open = invitation.status === 'PENDING';
      const expired = open && Date.parse(invitation.expiresAt) <= Date.now();
      const failed = delivery.some(
        (row) =>
          row.workspaceId === context.activeWorkspaceId &&
          row.subjectId === invitation.id &&
          ['FAILED', 'SUPPRESSED'].includes(row.status),
      );
      const repeated =
        invitations.filter(
          (row) =>
            row.recipientHash === invitation.recipientHash &&
            row.contractId === invitation.contractId,
        ).length > 1;
      const accepted = acceptances.filter(
        (row) =>
          row.workspaceId === context.activeWorkspaceId &&
          row.contractId === invitation.contractId &&
          row.documentVersionId === invitation.documentVersionId &&
          row.documentHash === invitation.documentHash,
      );
      const advice: Record<string, string> = {
        atlas: `Review the authorized ${invitation.proposedRole.toLowerCase()} invitation for agreement ${invitation.contractId}; version ${invitation.documentVersionId}.`,
        coordinator: failed
          ? 'Delivery failed or was suppressed. Review provider evidence before retrying.'
          : expired
            ? 'The invitation claim deadline passed. Review and issue a replacement if appropriate.'
            : open
              ? 'Contact verification and invitation claim remain pending; scheduled reminders are bounded.'
              : `The invitation is ${invitation.status.toLowerCase()}. Review the next recorded task.`,
        risk: repeated
          ? 'Multiple invitation generations exist for this agreement and contact. Review the recorded replacement and revocation history.'
          : 'Invitation limits and verified-contact binding remain required. Review any reported misuse.',
        advisor: open
          ? 'The recipient must verify the invited contact and claim the invitation before making an agreement decision.'
          : 'Invitation claim and agreement acceptance are separate decisions. Guide the recipient to their protected agreement review.',
        validation: `${accepted.length} exact-version acceptance record(s). Party verification, representative authority and Progressive Trust are still enforced before signing.`,
        analytics: `${invitations.length} recorded invitation(s); ${invitations.filter((row) => row.status === 'ACCEPTED').length} claimed. These counts do not establish newly acquired accounts.`,
      };
      for (const [agentId, reason] of Object.entries(advice)) {
        if (
          policies.find((row) => row.payload.agentId === agentId)?.payload
            .enabled === false
        )
          continue;
        findings.push({
          agentId,
          recordId: invitation.id,
          title: 'Counterparty invitation',
          signal: failed
            ? 'invitation-delivery-failed'
            : expired
              ? 'invitation-expired'
              : open
                ? 'invitation-pending'
                : 'invitation-review',
          reason,
          href: '/invitations',
          basis:
            'Deterministic authorized record finding. Agents cannot claim, accept, sign or grant authority.',
        });
      }
    }
  }
  // Field proof guidance is record-based. Neither raw coordinates, image bytes, content
  // hashes nor provider references are put into the AI advisory candidate list.
  const mayReviewField = permissions.includes('evidence-packages:verify');
  const maySubmitField = permissions.includes('evidence-packages:create');
  if (
    (mayReviewField || maySubmitField) &&
    policies.find((row) => row.payload.agentId === 'evidence')?.payload
      .enabled !== false
  ) {
    const packages = (
      await trustStore.list<
        import('@assurapay/execution-orchestration').EvidencePackage
      >('evidencePackages')
    )
      .filter(
        (row) =>
          row.workspaceId === context.activeWorkspaceId &&
          (!('tenantId' in row) || row.tenantId === context.tenantId) &&
          (mayReviewField ||
            row.chainOfCustody?.some(
              (entry) =>
                entry.action === 'SUBMITTED' &&
                entry.actorId === context.actorUserId,
            )) &&
          Array.isArray(row.files) &&
          row.files.some((file) =>
            file.reference.startsWith('field-proof:v1:'),
          ) &&
          ['SUBMITTED', 'REJECTED'].includes(row.status),
      )
      .slice(0, 6);
    for (const pkg of packages)
      findings.push({
        agentId: 'evidence',
        recordId: pkg.id,
        title: 'Delivery photo & location',
        signal:
          pkg.status === 'REJECTED'
            ? 'field-proof-recapture'
            : 'field-proof-review',
        reason:
          pkg.status === 'REJECTED'
            ? 'Review the rejection and collect new delivery evidence.'
            : mayReviewField
              ? 'Inspect the private photo and recorded location and tracking checks; independently decide the evidence review.'
              : 'Your private field evidence is awaiting an independent reviewer.',
        href: '/execution-orchestration',
        basis:
          'Authorized record finding. An AI recommendation cannot verify evidence, establish eligibility or authorize settlement.',
      });
  }
  for (const agent of CONTEXTUAL_AGENTS) {
    const policy = policies.find((row) => row.payload.agentId === agent.id);
    if (policy?.payload.enabled === false) continue;
    for (const id of sources[agent.id]) {
      const type = RECORD_TYPES.find((row) => row.id === id);
      if (!type || !permissions.includes(type.permissionKey)) continue;
      const records = (await trustStore.list<Row>(type.collection)).filter(
        (row) =>
          row.workspaceId === context.activeWorkspaceId &&
          (!row.tenantId || row.tenantId === context.tenantId),
      );
      for (const record of records) {
        const overdue =
          record.dueDate &&
          Date.parse(record.dueDate) < Date.now() &&
          !['COMPLETED', 'CLOSED', 'SETTLED', 'CERTIFIED'].includes(
            record.status ?? '',
          );
        const unresolved =
          record.matched === false ||
          [
            'FAILED',
            'REVERSED',
            'REQUESTED',
            'PENDING',
            'SUBMITTED',
            'DRAFT',
          ].includes(record.status ?? '');
        if (!overdue && !unresolved) continue;
        findings.push({
          agentId: agent.id,
          recordId: record.id,
          title: record.title ?? type.title,
          signal: overdue
            ? 'deadline-overdue'
            : record.matched === false
              ? 'reconciliation-unmatched'
              : (`record-${record.status?.toLowerCase()}` as AdvisorySignal),
          reason: overdue
            ? 'Review the recorded delivery deadline.'
            : record.matched === false
              ? 'Review the unmatched reconciliation.'
              : `Review the recorded ${record.status?.toLowerCase()} state.`,
          href: `/records/${type.id}/${record.id}`,
          basis:
            'Deterministic record finding; no model inference or protected action.',
        });
        if (findings.length >= 50) return findings;
      }
    }
  }
  return findings;
}
