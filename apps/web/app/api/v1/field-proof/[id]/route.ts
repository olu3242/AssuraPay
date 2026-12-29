import {
  authorizedContextForRoute,
  errorResponse,
} from '../../../../../lib/trust-app';
import { trustStore } from '../../../../../lib/persistence';
import {
  FIELD_DELIVERY_PROOF_KIND,
  type EvidencePackage,
  type EvidenceRequirement,
} from '@assurapay/execution-orchestration';
import { readFieldProof } from '../../../../../lib/field-proof';
import { privateFieldStorage } from '../../../../../lib/private-field-storage';

export async function GET(
  request: Request,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const context = await authorizedContextForRoute(request);
    const { id } = await props.params;
    const pkg = (
      await trustStore.list<EvidencePackage>('evidencePackages')
    ).find(
      (row) => row.id === id && row.workspaceId === context.activeWorkspaceId,
    );
    if (!pkg)
      return Response.json({ error: 'RECORD_NOT_FOUND' }, { status: 404 });
    const requirements = (
      await trustStore.list<EvidenceRequirement>('evidenceRequirements')
    ).filter(
      (row) =>
        row.workspaceId === context.activeWorkspaceId &&
        row.deliverableId === pkg.deliverableId &&
        row.kind === FIELD_DELIVERY_PROOF_KIND,
    );
    const storage = privateFieldStorage();
    const previews = [];
    const fieldFiles = pkg.files.filter((file) =>
      file.reference.startsWith('field-proof:v1:'),
    );
    const selected = new URL(request.url).searchParams.get('requirement');
    const target = selected
      ? fieldFiles.filter((file) => file.requirementId === selected)
      : fieldFiles;
    for (const file of target.slice(0, 1)) {
      const requirement = requirements.find(
        (row) => row.id === file.requirementId,
      );
      if (!requirement) throw new Error('FIELD_PROOF_REQUIREMENT_MISMATCH');
      const { proof, check } = await readFieldProof(storage, {
        context,
        workItemId: pkg.workItemId,
        deliverableId: pkg.deliverableId,
        requirement,
        file,
        mode: 'review',
      });
      previews.push({
        requirementId: requirement.id,
        photo: proof.photo,
        mimeType: proof.mimeType,
        receivedAt: proof.receivedAt,
        check,
      });
    }
    // Bounded: one photo preview per request, never arbitrary object path or a public URL.
    return Response.json(
      {
        previews,
        requirementIds: fieldFiles.map((file) => file.requirementId),
      },
      {
        headers: {
          'cache-control': 'private, no-store',
          'x-content-type-options': 'nosniff',
        },
      },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
