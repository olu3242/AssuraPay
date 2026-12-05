import { z } from 'zod';
import { withTrustScope } from '@assurapay/database';
import {
  CounterpartyInvitationService,
  InvitationError,
  invitationContext,
  type InvitationActor,
} from '@assurapay/agreement-creation';
import { errorResponse } from './trust-app';
import { trustStore } from './persistence';
import {
  notificationEngine,
  getCounterpartyInvitationService,
} from './flow-app';
import { counterpartyInvitationCodec } from './invitation-delivery';
import type { RequestContext } from '@assurapay/shared';
export const invitationInput = z
  .object({
    contractId: z.string().min(1).max(120),
    documentVersionId: z.string().min(1).max(120),
    initiatorPartyId: z.string().min(1).max(120),
    initiatorRole: z.enum(['BUYER', 'SELLER']),
    proposedRole: z.enum(['BUYER', 'SELLER']),
    channel: z.enum(['EMAIL', 'SMS']),
    contact: z.string().min(3).max(254),
    recipientName: z.string().trim().min(1).max(120),
    businessName: z.string().max(160).optional(),
    personalMessage: z.string().max(1000).optional(),
    termsText: z.string().min(1).max(20000),
  })
  .strict();
const actionInput = z
  .object({
    documentVersionId: z.string().max(120).optional(),
    documentHash: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    termsText: z.string().max(20000).optional(),
  })
  .strict();
const responseInput = z
  .object({
    decision: z.enum(['ACCEPT', 'DECLINE', 'AMENDMENT', 'CLARIFICATION']),
    documentVersionId: z.string().min(1).max(120),
    documentHash: z.string().regex(/^[a-f0-9]{64}$/),
    reason: z.string().max(2000).optional(),
  })
  .strict();
const cookieName = 'assurapay_counterparty_invitation';
export function invitationOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (
    request.headers.get('sec-fetch-site') === 'cross-site' ||
    (origin && origin !== new URL(request.url).origin)
  )
    throw new InvitationError('INVITATION_ORIGIN_DENIED');
}
export async function invitationJson(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > 250000)
    throw new InvitationError('INVITATION_INPUT_TOO_LARGE');
  try {
    return JSON.parse(raw);
  } catch {
    throw new InvitationError('INVITATION_INPUT_INVALID');
  }
}
function tokenOf(request: Request) {
  const token = request.headers
    .get('cookie')
    ?.split(';')
    .map((value) => value.trim())
    .find((value) => value.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1);
  if (!token) throw new InvitationError('INVITATION_UNAVAILABLE');
  return token;
}
export function invitationResponse(
  value: unknown,
  status = 200,
  token?: string,
) {
  const response = Response.json(value, {
    status,
    headers: {
      'Cache-Control': 'no-store, private',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });
  if (token)
    response.headers.append(
      'Set-Cookie',
      cookieName +
        '=' +
        token +
        '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000',
    );
  return response;
}
export function invitationErrorResponse(error: unknown) {
  if (
    !(error instanceof z.ZodError) &&
    !(error instanceof InvitationError) &&
    !(
      error instanceof Error &&
      /^(INVITATION_|COUNTERPARTY_)/.test(error.message)
    )
  )
    return errorResponse(error);
  const code =
    error instanceof z.ZodError
      ? 'INVITATION_INPUT_INVALID'
      : error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message)
        ? error.message
        : 'INVITATION_UNAVAILABLE';
  const status =
    code.includes('CONFIGUR') || code.includes('PERSISTENCE')
      ? 503
      : code.includes('RATE_LIMIT')
        ? 429
        : code.includes('ORIGIN') ||
            code.includes('MISMATCH') ||
            code.includes('REQUIRED')
          ? 403
          : code.includes('INVALID') || code.includes('TOO_LARGE')
            ? 400
            : 409;
  return invitationResponse({ error: code }, status);
}
export function invitationService() {
  return getCounterpartyInvitationService();
}
async function actorOf(context: RequestContext): Promise<InvitationActor> {
  const actor = (await trustStore.list<InvitationActor>('identities')).find(
    (row) => row.id === context.actorUserId,
  );
  if (!actor || actor.status !== 'ACTIVE')
    throw new InvitationError('INVITATION_IDENTITY_REQUIRED');
  return actor;
}
export async function withInvitation<T>(
  raw: string,
  actorId: string | undefined,
  operation: (service: CounterpartyInvitationService) => Promise<T>,
) {
  // No caller-supplied tenant or membership enters the scope: authenticate the server-signed locator first.
  const locator = counterpartyInvitationCodec().decode(raw);
  return withTrustScope(
    { tenantId: locator.tenantId, workspaceId: locator.workspaceId, actorId },
    () => operation(invitationService()),
  );
}
export async function publicInvitationSession(request: Request) {
  try {
    if (request.method === 'POST') {
      invitationOrigin(request);
      const { token } = z
        .object({ token: z.string().min(40).max(2399) })
        .strict()
        .parse(await invitationJson(request));
      const preview = await withInvitation(token, undefined, (service) =>
        service.preview(token),
      );
      return invitationResponse(preview, 200, token);
    }
    const token = tokenOf(request);
    return invitationResponse(
      await withInvitation(token, undefined, (service) =>
        service.preview(token),
      ),
    );
  } catch (error) {
    return invitationErrorResponse(error);
  }
}
export async function manageInvitations(
  request: Request,
  context: RequestContext,
) {
  try {
    if (request.method !== 'GET') invitationOrigin(request);
    const service = invitationService();
    if (request.method === 'GET')
      return invitationResponse(
        await service.list(
          context,
          new URL(request.url).searchParams.get('contractId') ?? undefined,
        ),
      );
    const input = invitationInput.parse(
      await invitationJson(request),
    ) as Parameters<CounterpartyInvitationService['create']>[1];
    const created = await service.create(context, input);
    // Queue durability is independent of a provider outage. Submission evidence stays truthful.
    const delivery = await notificationEngine.deliverPending(context);
    return invitationResponse({ invitation: created, delivery }, 201);
  } catch (error) {
    return invitationErrorResponse(error);
  }
}
export async function invitationManagementAction(
  request: Request,
  id: string,
  action: string,
  context: RequestContext,
) {
  try {
    invitationOrigin(request);
    const service = invitationService();
    if (action === 'share')
      return invitationResponse(await service.share(context, id));
    if (action === 'resend' || action === 'revoke') {
      const value = await service.manage(context, id, action);
      if (action === 'resend') await notificationEngine.deliverPending(context);
      return invitationResponse(value);
    }
    if (action === 'readiness')
      return invitationResponse(await service.readiness(context, id));
    const input = actionInput.parse(await invitationJson(request));
    if (action === 'replace' && input.documentVersionId && input.termsText)
      return invitationResponse(
        await service.replaceVersion(
          context,
          id,
          input.documentVersionId,
          input.termsText,
        ),
        201,
      );
    if (
      action === 'accept-version' &&
      input.documentVersionId &&
      input.documentHash
    )
      return invitationResponse(
        await service.acceptAsInitiator(
          context,
          id,
          input.documentVersionId,
          input.documentHash,
        ),
      );
    throw new InvitationError('INVITATION_ACTION_INVALID');
  } catch (error) {
    return invitationErrorResponse(error);
  }
}
export async function recoverInvitations(
  request: Request,
  context: RequestContext,
) {
  try {
    invitationOrigin(request);
    const recovery = await invitationService().recover(context);
    const delivery = await notificationEngine.deliverPending(context);
    return invitationResponse({ recovery, delivery });
  } catch (error) {
    return invitationErrorResponse(error);
  }
}
export async function invitationOptions(
  request: Request,
  context: RequestContext,
) {
  try {
    const contracts = (
      await trustStore.list<{
        id: string;
        workspaceId: string;
        ownerUserId: string;
        title: string;
        contractNumber: string;
      }>('agreements')
    ).filter(
      (row) =>
        row.workspaceId === context.activeWorkspaceId &&
        row.ownerUserId === context.actorUserId,
    );
    const documents = await trustStore.list<{
      id: string;
      workspaceId: string;
      contractId: string;
      number: number;
      contentHash: string;
    }>('documentVersions');
    return invitationResponse({
      agreements: contracts.map((contract) => ({
        id: contract.id,
        title: contract.title,
        reference: contract.contractNumber,
        documents: documents
          .filter(
            (row) =>
              row.workspaceId === context.activeWorkspaceId &&
              row.contractId === contract.id,
          )
          .map(({ id, number, contentHash }) => ({ id, number, contentHash })),
      })),
    });
  } catch (error) {
    return invitationErrorResponse(error);
  }
}
export async function bulkInvitations(
  request: Request,
  context: RequestContext,
) {
  try {
    invitationOrigin(request);
    const { invitations } = z
      .object({ invitations: z.array(invitationInput).min(1).max(20) })
      .strict()
      .parse(await invitationJson(request));
    const results = [];
    for (let index = 0; index < invitations.length; index++) {
      try {
        results.push({
          index,
          status: 'CREATED',
          invitation: await invitationService().create(
            context,
            invitations[index] as Parameters<
              CounterpartyInvitationService['create']
            >[1],
          ),
        });
      } catch (error) {
        results.push({
          index,
          status: 'REFUSED',
          error:
            error instanceof Error && /^[A-Z_]+$/.test(error.message)
              ? error.message
              : 'INVITATION_UNAVAILABLE',
        });
      }
    }
    const delivery = await notificationEngine.deliverPending(context);
    return invitationResponse({ results, delivery }, 207);
  } catch (error) {
    return invitationErrorResponse(error);
  }
}
export async function receivedInvitations(
  request: Request,
  context: RequestContext,
) {
  try {
    if (request.method !== 'GET') invitationOrigin(request);
    const actor = await actorOf(context);
    return await withTrustScope({ actorId: actor.id }, async () => {
      if (request.method === 'GET')
        return invitationResponse(await invitationService().received(actor));
      const input = z
        .object({ invitationId: z.string().min(1).max(120) })
        .strict()
        .parse(await invitationJson(request));
      const token = await invitationService().receivedToken(
        actor,
        input.invitationId,
      );
      return invitationResponse({ ready: true }, 200, token);
    });
  } catch (error) {
    return invitationErrorResponse(error);
  }
}
export async function invitationParticipation(
  request: Request,
  action: string | undefined,
  context: RequestContext,
) {
  try {
    if (request.method !== 'GET') invitationOrigin(request);
    const actor = await actorOf(context),
      token = tokenOf(request);
    return await withInvitation(token, actor.id, async (service) => {
      if (request.method === 'GET')
        return invitationResponse(await service.review(token, actor));
      if (action === 'claim')
        return invitationResponse(await service.claim(token, actor), 201);
      if (action === 'respond')
        return invitationResponse(
          await service.respond(
            token,
            actor,
            responseInput.parse(await invitationJson(request)) as Parameters<
              CounterpartyInvitationService['respond']
            >[2],
          ),
        );
      if (action === 'request-otp') {
        const result = await service.requestPhoneVerification(token, actor);
        const scope = counterpartyInvitationCodec().decode(token);
        const delivery = await notificationEngine.deliverForEvent(
          {
            tenantId: scope.tenantId,
            workspaceId: scope.workspaceId,
            actorId: actor.id,
            correlationId: context.correlationId,
          },
          scope.id,
        );
        return invitationResponse({ ...result, delivery }, 202);
      }
      if (action === 'verify-otp') {
        const input = z
          .object({
            challengeId: z.string().max(120),
            code: z.string().regex(/^\d{6}$/),
          })
          .strict()
          .parse(await invitationJson(request));
        return invitationResponse(
          await service.verifyPhone(
            token,
            actor,
            input.challengeId,
            input.code,
          ),
        );
      }
      if (action === 'decline') {
        const input = z
          .object({ reason: z.string().min(1).max(2000) })
          .strict()
          .parse(await invitationJson(request));
        return invitationResponse(
          await service.declineInvitation(token, actor, input.reason),
        );
      }
      throw new InvitationError('INVITATION_ACTION_INVALID');
    });
  } catch (error) {
    return invitationErrorResponse(error);
  }
}
