import type { RequestContext, TrustPersistence } from '@assurapay/shared';
import { requireActiveWorkspace } from '@assurapay/shared';
import { recordType } from './record-reads';
type Row = { id: string; workspaceId: string; [key: string]: unknown };
/** A document reference is visible only through an authorized, explicitly connected parent. */
export async function recordDocuments(
  store: TrustPersistence,
  context: RequestContext,
  typeId: string,
  id: string,
  permissionKeys: readonly string[],
) {
  requireActiveWorkspace(context);
  const type = recordType(typeId);
  if (!type || !permissionKeys.includes(type.permissionKey))
    throw new Error('DOCUMENT_ACCESS_DENIED');
  const record = (await store.list<Row>(type.collection)).find(
    (row) => row.id === id && row.workspaceId === context.activeWorkspaceId,
  );
  if (!record) throw new Error('RECORD_NOT_FOUND');
  const documents: Record<string, unknown>[] = [];
  for (const collection of [
    'documentVersions',
    'evidencePackages',
    'signaturePackages',
  ])
    for (const row of await store.list<Row>(collection)) {
      if (row.workspaceId !== context.activeWorkspaceId) continue;
      const connected =
        row.contractId === id ||
        row.agreementId === id ||
        row.milestoneId === id ||
        row.workItemId === id ||
        record.evidencePackageId === row.id ||
        record.documentVersionId === row.id;
      if (connected)
        documents.push({
          id: row.id,
          kind: collection,
          title: row.title ?? row.filename ?? row.name ?? collection,
          status: row.status,
          documentHash: row.documentHash ?? row.contentHash,
          createdAt: row.createdAt,
        });
    }
  return documents;
}
