'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  LayoutDashboard,
  ShieldCheck,
  FileText,
  CalendarCheck,
  PackageCheck,
  Landmark,
  ClipboardCheck,
  Sparkles,
} from 'lucide-react';
import { scopedGet } from './scoped-fetch';
import { ThemeToggle } from './theme';
import { activeSection, SECTIONS } from './navigation-sections';
import {
  commercialView,
  readCommercialView,
  rememberCommercialView,
  type CommercialView,
} from '../../lib/commercial-view';

/**
 * The application chrome: brand, sections, the active workspace, and the one primary action.
 *
 * ## One header, extended — not a second one
 *
 * This component already rendered on every route from `layout.tsx`. The audit that prompted this
 * change asked for a new `components/layout/AppHeader.tsx`; building it would have left two headers
 * in one application, which is the duplicate-framework outcome the working agreement forbids. So the
 * header that exists grew the two things it was genuinely missing: a way to see and change which
 * workspace you are acting in, and the primary action.
 *
 * ## The styling is in `globals.css`, in tokens
 *
 * The audit specified the surface as Tailwind utilities — `backdrop-blur-md bg-white/80
 * dark:bg-slate-900/80`. **This application has no Tailwind**: no config, no dependency, no build
 * step for it. Those class names would have been inert strings, producing a header that looked
 * finished in the diff and unchanged in the browser. The same surface is expressed in
 * `.app-navigation` against the `--ap-*` tokens, which is also what makes it follow the per-persona
 * accent instead of hard-coding one blue.
 *
 * ## The switcher shows what the session says, never what the page assumed
 *
 * Workspace context is server state: an assertion is minted *for* a workspace and refused for one
 * the caller is not an active member of. So the switcher reads `/api/v1/auth/session` and
 * `/api/v1/me/workspaces` and shows that, and switching POSTs `activate-context` — the same call the
 * bootstrap console makes, for the same reason: the refusal comes from proven membership rather than
 * from this component being trusted. A header that cached a workspace name would eventually display
 * authority the session no longer carries.
 */

type Workspace = { id: string; name?: string; tenantId?: string };

type Session = {
  activeWorkspaceId?: string;
  workspaceId?: string;
  userId?: string;
};

const sectionIcons = {
  '/start': LayoutDashboard,
  '/parties': ShieldCheck,
  '/contracts': FileText,
  '/performance-blueprint': CalendarCheck,
  '/execution': PackageCheck,
  '/settlements': Landmark,
  '/approvals': ClipboardCheck,
  '/workflow-intelligence': Sparkles,
};

export function AppNavigation() {
  const pathname = usePathname();
  const [view, setView] = useState<CommercialView>();
  const [session, setSession] = useState<Session | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [switching, setSwitching] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    const response = await fetch('/api/v1/auth/session', { cache: 'no-store' });
    if (!response.ok) {
      // Signed out is the ordinary case on the public routes, not an error worth showing.
      setSession(null);
      setView(undefined);
      setWorkspaces([]);
      return;
    }
    const current = (await response.json()) as Session;
    setSession(current);
    const active = current.activeWorkspaceId ?? current.workspaceId;
    const fromRoute = commercialView(
      pathname.startsWith('/workspace/') ? pathname.split('/')[2] : undefined,
    );
    if (fromRoute && current.userId && active)
      rememberCommercialView(current.userId, active, fromRoute);
    setView(fromRoute ?? readCommercialView(current.userId, active));

    // `scopedGet` rather than a bare fetch, and the reason is a measurement rather than a
    // preference. `GET /v1/me/workspaces` is declared `access: 'identity'`, which reads like "a
    // session is enough" — it is not. The gateway answered `401 GATEWAY_ASSERTION_MISSING`, so the
    // route needs an assertion like any other, and the first version of this component sent none
    // and rendered no switcher at all: a header that looked correct and silently showed nothing.
    //
    // There is no circularity in minting one first. An assertion is minted *for* a workspace, and
    // the session already names the active one; listing the rest is what needs the call. With no
    // workspace active there is nothing to mint with and nothing to switch between, which is
    // exactly the state in which no switcher should appear.
    const mine = await scopedGet<unknown>('/api/v1/me/workspaces');
    // The route answers with the array itself, not an object wrapping it — read from the route
    // rather than assumed, which is the other half of the same mistake.
    setWorkspaces(
      mine.kind === 'ok' && Array.isArray(mine.value)
        ? (mine.value as Workspace[])
        : [],
    );
  }, [pathname]);

  useEffect(() => {
    void load().catch(() => {
      setSession(null);
      setWorkspaces([]);
      setView(undefined);
    });
    setSectionsOpen(false);
    // Re-read on navigation: activating a workspace on `/start` must be reflected here without a
    // reload, and the session is the only thing that knows it changed.
  }, [load, pathname]);

  useEffect(() => {
    if (!sectionsOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node))
        setSectionsOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [sectionsOpen]);

  const activeWorkspaceId = session?.activeWorkspaceId ?? session?.workspaceId;
  const currentSection = activeSection(pathname);
  const commercial = activeWorkspaceId && view;
  const sections = commercial
    ? [
        {
          label: 'Workspace home',
          href: `/workspace/${view}`,
          icon: LayoutDashboard,
        },
        { label: 'Agreements', href: '/contracts', icon: FileText },
        {
          label: view === 'buyer' ? 'Track delivery' : 'Delivery & evidence',
          href: '/execution',
          icon: PackageCheck,
        },
        { label: 'Payment status', href: '/settlements', icon: Landmark },
        { label: 'Account & switch role', href: '/start', icon: ShieldCheck },
        { label: 'Settings', href: '/settings', icon: ClipboardCheck },
      ]
    : SECTIONS.map((section) => ({
        ...section,
        icon: sectionIcons[section.href],
      }));
  const selectedHref = commercial
    ? pathname.startsWith('/workspace/')
      ? `/workspace/${view}`
      : pathname === '/settings'
        ? '/settings'
        : sections.some((section) => section.href === currentSection)
          ? currentSection
          : undefined
    : currentSection;

  const activate = useCallback(
    async (workspaceId: string) => {
      if (!workspaceId || workspaceId === activeWorkspaceId) return;
      setSwitching(true);
      try {
        const minted = await fetch('/api/v1/auth/assertion', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ workspaceId }),
        });
        // A refusal here is the correct answer, not a failure to report loudly: the assertion is
        // minted for this workspace and refused for one the caller is not an active member of.
        if (minted.ok) {
          const { assertion } = (await minted.json()) as { assertion: string };
          const activated = await fetch(
            `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/activate-context`,
            {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'x-assurapay-identity-assertion': assertion,
              },
              body: JSON.stringify({}),
            },
          );
          if (activated.ok && view) {
            window.location.assign('/start');
            return;
          }
        }
        await load();
      } finally {
        setSwitching(false);
      }
    },
    [activeWorkspaceId, load, view],
  );

  // The landing page carries its own chrome, scoped under `#assurapay-landing` with its own
  // semantic layer over these same tokens. Rendering this header there would put two brands on one
  // screen.
  if (pathname === '/') return null;

  return (
    <header
      ref={headerRef}
      className="app-navigation"
      data-testid="app-navigation"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setSectionsOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && sectionsOpen) {
          setSectionsOpen(false);
          menuButton.current?.focus();
        }
      }}
    >
      <Link href="/" className="app-brand" aria-label="AssuraPay home">
        <img src="/images/assurapay-symbol.png" width="40" height="55" alt="" />
        {/* Split so the second syllable takes the brand colour, as the landing's wordmark does.
            A nested span rather than a `::after` carrying the text: generated content is not
            reliably in the accessibility tree, and "Assura" is not the product's name. */}
        <strong>
          Assura<span>Pay</span>
        </strong>
      </Link>

      <div className="app-navigation__actions">
        {activeWorkspaceId && workspaces.length > 0 && (
          <label className="app-workspace" data-testid="workspace-switcher">
            <span className="app-workspace__label">Workspace</span>
            <select
              data-testid="workspace-switcher-select"
              value={activeWorkspaceId}
              disabled={switching}
              onChange={(event) => void activate(event.target.value)}
            >
              {workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>
                  {workspace.name?.trim() || workspace.id}
                </option>
              ))}
            </select>
          </label>
        )}
        {/* The primary action, and only where it can succeed. Offering "New agreement" to a caller
            with no workspace active would lead to a route that refuses, which is worse than not
            offering it — `authoring.create` needs a workspace to create the agreement in. */}
        {activeWorkspaceId && (
          <Link
            className="button button--primary app-navigation__cta"
            href={commercial ? `/workspace/${view}` : '/contracts'}
            data-testid="new-agreement"
          >
            {commercial
              ? `${view === 'buyer' ? 'Buyer' : 'Seller'} home`
              : 'Open agreements'}
          </Link>
        )}
        {/* Last in the row, and present whether or not a workspace is active: the theme is a reading
            preference, not an authority. It is the same control the landing page has carried since it
            was redesigned, which is what makes the two headers one header in two places. */}
        <ThemeToggle />
      </div>
      <button
        ref={menuButton}
        type="button"
        className="app-navigation__menu"
        aria-expanded={sectionsOpen}
        aria-controls="application-sections"
        onClick={() => setSectionsOpen((open) => !open)}
      >
        <span>
          <small>Navigate</small>
          {sections.find((section) => section.href === selectedHref)?.label ??
            'Application sections'}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <nav
        id="application-sections"
        aria-label="Application"
        data-expanded={sectionsOpen}
        hidden={!sectionsOpen}
      >
        {sections.map((section) => {
          const Icon = section.icon;
          return (
            <Link
              key={section.href}
              href={section.href}
              onClick={() => setSectionsOpen(false)}
              aria-current={selectedHref === section.href ? 'page' : undefined}
            >
              <Icon size={16} aria-hidden="true" />
              {section.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
