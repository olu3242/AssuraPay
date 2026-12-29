import { PERSONA_THEMES } from './product-model';
import { PERSONAS, persona, type Persona, type PersonaId } from './personas';
import { ROUTE_PERMISSION_REQUIREMENTS } from './route-permissions';

/**
 * Persona workspaces — presentation over the authorization model that already exists.
 *
 * ## What this is not
 *
 * It is not a second persona framework. `personas.ts` already defines ten personas as compositions of
 * permission keys the route table enforces, with `mustNotHold` separations and a guard that fails the build if a
 * persona names a key no route requires. PR #46 builds on that same table unchanged and binds agent capability
 * policy to it. Introducing `PersonaDefinition` and `PersonaAssignment` tables beside that would be a parallel
 * authority model competing with the grant model — the thing the brief's own rules forbid.
 *
 * So the two concepts are kept apart, because they answer different questions:
 *
 * - a **persona** is what a principal may do. It is grants, it is enforced server-side, and it is the only thing
 *   that decides anything.
 * - a **workspace** is how the product presents itself to someone doing that job: a name, an accent, a
 *   navigation set, a dashboard.
 *
 * The brief says the same thing in its own words — "UI visibility is not authorization", and buyer and seller
 * are "contextual commercial roles" whose available actions must come from "the agreement relationship and
 * authorization policy, not simply the selected workspace color". A workspace here therefore *names* the
 * personas it presents and derives everything else from their grants. Switching workspace changes what is shown.
 * It cannot change what is permitted, because nothing in this file is consulted when a request is authorized.
 *
 * ## Navigation is derived, not declared
 *
 * Every module below names the route it opens and, where that route is permission-gated, the key that gates it.
 * `unreachableModules` asserts the workspace's personas actually hold that key, so a workspace cannot advertise
 * a destination the server would refuse. A hand-written navigation list would drift from the route table the
 * moment a key changed, and the drift would surface to a user as a menu item that 403s.
 */

export type PersonaWorkspaceId =
  | 'buyer'
  | 'seller'
  | 'enterprise'
  | 'finance'
  | 'verifier'
  | 'disputes'
  | 'compliance'
  | 'admin';

export type PersonaWorkspaceModule = {
  readonly label: string;
  /** An existing application route. The suite follows every one of these rather than trusting it. */
  readonly href: string;
  /**
   * The permission key gating this module's route, when it has one.
   *
   * Present means "this workspace's personas must hold this key". Absent means the route is identity-class or
   * public — reachable by any signed-in caller — which is true of the account and onboarding screens.
   */
  readonly requires?: string;
  /**
   * A capability shared across workspaces rather than owned by this one's personas.
   *
   * Release approval is the case this exists for. It is a governed capability surfaced wherever an authorized
   * person is working — the approvals inbox stays canonical at `/approvals`, and each workspace links to the
   * same records rather than growing its own approval system.
   *
   * It cannot be expressed by composing the `approver` persona into those workspaces, and the reason is worth
   * stating. `agreement-owner.mustNotHold` names `approval-requests:decide`, which `approver` grants, so an
   * Enterprise workspace presenting both would stand on both sides of a prohibition the persona model makes
   * explicitly — drafting an agreement and deciding it. Marking the module contextual keeps the separation: the
   * workspace offers it, and only a caller who actually holds the key ever sees it.
   *
   * `unreachableModules` therefore skips these, because the workspace's personas are not expected to hold the
   * key. Everything else still applies: the key must be real, and the route must exist.
   */
  readonly contextual?: true;
};

export type PersonaWorkspace = {
  readonly id: PersonaWorkspaceId;
  readonly title: string;
  /** What the person in this workspace is trying to achieve, in their language rather than the platform's. */
  readonly purpose: string;
  /**
   * The accent that distinguishes this workspace's chrome, used as a **fill** behind white text.
   *
   * Every one of these clears WCAG AA for normal text both as a foreground on the light canvas and inverted
   * behind white text — measured, not assumed; the lowest is the verifier's amber at 4.80:1. Status
   * colours are deliberately not here: red, amber and green mean the same thing in every workspace, and
   * recolouring them per persona would make a failed payment look different depending on who was looking at it.
   *
   * It does not change with the theme. The primary action keeps one fill in both, which is what the landing
   * page's own button does, and it means this value needs one measurement rather than two.
   */
  readonly accent: string;
  /**
   * The same accent as **text**, on the dark theme's background.
   *
   * The two jobs cannot share a value once there is a dark theme: `#172554` on `#0b1220` is 1.3:1. So the fill
   * above stays put and this is what the eyebrow, the current section, the selected tab and the switcher use
   * when `data-theme="dark"` — a lightened member of the same hue family, so the workspace stays recognisable
   * rather than collapsing into one legible blue.
   *
   * On the light theme there is no second value: `globals.css` points `--ap-accent-text` at `--ap-accent`.
   * Measured against `--ap-bg`'s dark value, and `persona-workspaces.test.ts` recomputes every ratio.
   */
  readonly accentDark: string;
  /**
   * The personas this workspace presents. Authority comes from these and from nowhere else in this file.
   *
   * Several workspaces name more than one, because the brief's eight cut the existing ten differently rather
   * than matching them: "Enterprise" is the commercial owner and the delivery lead seen together, and
   * "Administrator" spans the organization and workspace administrators.
   */
  readonly personas: readonly PersonaId[];
  readonly modules: readonly PersonaWorkspaceModule[];
};

/** Modules every workspace carries, because every signed-in person needs them. */
const ACCOUNT: readonly PersonaWorkspaceModule[] = Object.freeze([
  { label: 'Account & workspace', href: '/start' },
  { label: 'Settings', href: '/settings' },
]);

/**
 * Release approval, offered in every workspace and visible only to whoever may actually decide.
 *
 * One capability, one inbox. `/approvals` stays canonical — a persona-specific approval screen would be a
 * second approval system over the same records, and two queues over one set of decisions is how a release
 * ends up approved twice or not at all.
 */
const RELEASE_APPROVAL: PersonaWorkspaceModule = Object.freeze({
  label: 'Release approvals',
  href: '/approvals',
  requires: 'authorization-decisions:approve',
  contextual: true,
});

export const PERSONA_WORKSPACES: readonly PersonaWorkspace[] = Object.freeze([
  {
    id: 'buyer',
    title: 'Buyer',
    purpose: 'Protect funds and confirm that what was agreed was delivered.',
    accent: PERSONA_THEMES.buyer.primary,
    accentDark: '#93B4FF',
    personas: ['customer'],
    modules: [
      {
        label: 'Agreements',
        href: '/contracts',
        requires: 'contracts:read',
        contextual: true,
      },
      { label: 'Invitations', href: '/invitations' },
      {
        label: 'Track delivery',
        href: '/execution',
        requires: 'deliverables:confirm',
      },
      {
        label: 'Payment status',
        href: '/settlements',
        requires: 'financial-position:read',
        contextual: true,
      },
      RELEASE_APPROVAL,
      ...ACCOUNT,
    ],
  },
  {
    id: 'seller',
    title: 'Seller',
    purpose: 'Deliver the work, evidence it, and get paid for it.',
    accent: PERSONA_THEMES.seller.primary,
    accentDark: '#6EE7B7',
    personas: ['supplier'],
    modules: [
      {
        label: 'Agreements',
        href: '/contracts',
        requires: 'contracts:read',
        contextual: true,
      },
      { label: 'Invitations', href: '/invitations' },
      {
        label: 'Delivery & evidence',
        href: '/execution',
        requires: 'evidence-requirements:create',
      },
      {
        label: 'Payment status',
        href: '/settlements',
        requires: 'financial-position:read',
        contextual: true,
      },
      RELEASE_APPROVAL,
      ...ACCOUNT,
    ],
  },
  {
    id: 'enterprise',
    title: 'Enterprise',
    purpose: 'Own the commercial relationship and run delivery across it.',
    accent: PERSONA_THEMES.enterprise.primary,
    accentDark: '#A5B4FC',
    personas: ['agreement-owner', 'execution-lead'],
    modules: [
      {
        label: 'Agreements',
        href: '/contracts',
        requires: 'agreement-contracts:create',
      },
      {
        label: 'Invitations',
        href: '/invitations',
      },
      {
        label: 'Delivery plan',
        href: '/performance-blueprint',
        requires: 'blueprint-milestones:create',
      },
      { label: 'Execution', href: '/execution' },
      { label: 'Portfolio', href: '/enterprise-analytics' },
      RELEASE_APPROVAL,
      ...ACCOUNT,
    ],
  },
  {
    id: 'finance',
    title: 'Financial operations',
    purpose: 'Fund, release and reconcile against work that was certified.',
    accent: PERSONA_THEMES.finance.primary,
    accentDark: '#67E8F9',
    personas: ['finance'],
    modules: [
      {
        label: 'Payments',
        href: '/settlements',
        requires: 'payment-instructions:create',
      },
      {
        label: 'Settlement',
        href: '/settlement-execution',
        requires: 'payment-instructions:submit',
      },
      { label: 'Agreements', href: '/contracts' },
      { label: 'Invitations', href: '/invitations' },
      RELEASE_APPROVAL,
      ...ACCOUNT,
    ],
  },
  {
    id: 'verifier',
    title: 'Independent verifier',
    purpose: 'Judge whether submitted evidence meets the definition of done.',
    accent: PERSONA_THEMES.verifier.primary,
    accentDark: '#FCD34D',
    personas: ['reviewer'],
    modules: [
      {
        label: 'Acceptance',
        href: '/completion-assurance',
        requires: 'acceptance-decisions:create',
      },
      { label: 'Delivery', href: '/execution' },
      { label: 'Agreements', href: '/contracts' },
      { label: 'Invitations', href: '/invitations' },
      RELEASE_APPROVAL,
      ...ACCOUNT,
    ],
  },
  {
    id: 'disputes',
    title: 'Dispute resolution',
    purpose:
      'Handle contested execution without deciding who benefits from it.',
    accent: PERSONA_THEMES.disputes.primary,
    accentDark: '#D8B4FE',
    personas: ['dispute-manager'],
    modules: [
      {
        label: 'Dispute register',
        href: '/disputes',
        requires: 'disputes:read',
      },
      {
        label: 'Releases under dispute',
        href: '/settlements',
        requires: 'release-requests:read',
      },
      RELEASE_APPROVAL,
      ...ACCOUNT,
    ],
  },
  {
    id: 'compliance',
    title: 'Compliance & risk',
    purpose:
      'Read the record and change nothing, which is what makes the reading trustworthy.',
    accent: PERSONA_THEMES.compliance.primary,
    accentDark: '#CBD5E1',
    personas: ['auditor'],
    modules: [
      { label: 'Agreements', href: '/contracts', requires: 'contracts:read' },
      { label: 'Trust & verification', href: '/parties' },
      { label: 'Legal', href: '/legal' },
      RELEASE_APPROVAL,
      ...ACCOUNT,
    ],
  },
  {
    id: 'admin',
    title: 'Platform administration',
    purpose:
      'Administer the organization, its workspaces and who may act in them.',
    accent: PERSONA_THEMES.admin.primary,
    accentDark: '#A5C4FF',
    personas: ['organization-administrator', 'workspace-administrator'],
    modules: [
      { label: 'Organization setup', href: '/setup', requires: 'roles:read' },
      {
        label: 'Workspace operations',
        href: '/operations',
        requires: 'flow-relay:read',
      },
      { label: 'Parties', href: '/parties' },
      { label: 'Legal', href: '/legal' },
      RELEASE_APPROVAL,
      ...ACCOUNT,
    ],
  },
]);

/**
 * The two places the brief's eight workspaces and the platform's ten personas do not meet.
 *
 * Recorded as data so the mismatch is visible and tested rather than described once and forgotten. Both are
 * findings about the proposal, not defects in it:
 *
 * - `approver` holds `authorization-decisions:approve` — the authority that lets money move — and the brief
 *   proposes no workspace for it, while `/approvals` is a built, working screen. Until that is settled the
 *   release approver has no workspace, which is why no workspace below claims the key.
 * - `disputes` is proposed as a workspace but no persona holds any `disputes:*` key, though the route table
 *   gates six dispute routes on them. The workspace exists here with no dispute module rather than with a module
 *   that 403s.
 */
export const PERSONA_WORKSPACE_GAPS = Object.freeze({
  personaWithoutWorkspace: 'approver' as PersonaId,
  workspaceWithoutPersona: 'disputes' as PersonaWorkspaceId,
  unclaimedDisputeKeys: Object.freeze(
    Object.values(ROUTE_PERMISSION_REQUIREMENTS)
      .flatMap((requirement) =>
        requirement.access === 'permission' &&
        requirement.permissionKey.startsWith('disputes:')
          ? [requirement.permissionKey]
          : [],
      )
      .filter((key, index, all) => all.indexOf(key) === index)
      .sort(),
  ),
});

export function workspace(id: PersonaWorkspaceId): PersonaWorkspace {
  const found = PERSONA_WORKSPACES.find((entry) => entry.id === id);
  if (!found) throw new Error(`unknown workspace: ${id}`);
  return found;
}

/** Every permission key this workspace's personas hold, which is the whole of its authority. */
export function workspaceGrants(entry: PersonaWorkspace): string[] {
  const personas: Persona[] = entry.personas.map((id) => persona(id));
  return [...new Set(personas.flatMap((held) => held.grants))].sort();
}

/**
 * Modules naming a key the workspace's personas do not hold.
 *
 * Always empty, and the test that keeps it so is what makes "UI visibility is not authorization" checkable
 * rather than merely stated: navigation is derived from grants, so it cannot advertise a destination the
 * gateway would refuse.
 */
export function unreachableModules(
  entry: PersonaWorkspace,
): PersonaWorkspaceModule[] {
  const held = new Set(workspaceGrants(entry));
  // Contextual modules are skipped: they belong to a capability shared across workspaces rather than to this
  // one's personas, so expecting those personas to hold the key would be the wrong question.
  return entry.modules.filter(
    (navItem) =>
      navItem.contextual !== true &&
      navItem.requires !== undefined &&
      !held.has(navItem.requires),
  );
}

/**
 * The workspaces a caller holding these keys can actually use.
 *
 * "Can use" means at least one gated module opens, not that every one does: a finance user who holds
 * `payment-instructions:create` but not `:submit` still belongs in the finance workspace, and hiding it until
 * they hold every key would leave them nowhere to go.
 *
 * A workspace whose modules are all ungated — today only `disputes`, which has no persona — opens for nobody.
 * That is deliberate: offering a workspace containing nothing but the account screens would be an empty room
 * with a door, and the gap it stands for is recorded in `PERSONA_WORKSPACE_GAPS` rather than papered over.
 *
 * The keys come from the caller's own grants, so this is a presentation filter over authority that already
 * exists. It never widens anything: a workspace listed here still has every one of its routes enforced.
 */
export function personaWorkspacesFor(
  permissionKeys: readonly string[],
): PersonaWorkspace[] {
  const held = new Set(permissionKeys);
  return PERSONA_WORKSPACES.filter((entry) =>
    entry.modules.some(
      (item) => item.requires !== undefined && held.has(item.requires),
    ),
  );
}

/** Personas presented by no workspace. A persona nobody can see is a persona nobody can use. */
export function personasWithoutWorkspace(): PersonaId[] {
  const presented = new Set(
    PERSONA_WORKSPACES.flatMap((entry) => entry.personas),
  );
  return PERSONAS.map((entry) => entry.id).filter((id) => !presented.has(id));
}
