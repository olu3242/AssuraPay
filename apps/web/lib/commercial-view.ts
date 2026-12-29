/** A reading/navigation preference only, never a membership, commercial relationship or grant. */
export type CommercialView = 'buyer' | 'seller';

export function commercialView(value: unknown): CommercialView | undefined {
  return value === 'buyer' || value === 'seller' ? value : undefined;
}

export const COMMERCIAL_VIEWS = [
  {
    id: 'buyer',
    title: 'Buyer',
    description: 'Manage agreements, track delivery and review payment status.',
  },
  {
    id: 'seller',
    title: 'Seller',
    description: 'Manage agreements, deliver work and track payment status.',
  },
] as const;

/** Scope the preference to a verified user and active workspace. Never share between accounts. */
function preferenceKey(userId: string, workspaceId: string): string {
  return `assurapay-commercial-view:${userId}:${workspaceId}`;
}

export function readCommercialView(
  userId: string | undefined,
  workspaceId: string | undefined,
): CommercialView | undefined {
  if (!userId || !workspaceId) return undefined;
  try {
    return commercialView(
      localStorage.getItem(preferenceKey(userId, workspaceId)),
    );
  } catch {
    return undefined;
  }
}

export function rememberCommercialView(
  userId: string,
  workspaceId: string,
  view: CommercialView,
): void {
  try {
    localStorage.setItem(preferenceKey(userId, workspaceId), view);
  } catch {
    // A browser with storage disabled can still navigate and use the active session.
  }
}
