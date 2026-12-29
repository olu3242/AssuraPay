'use client';

import Link from 'next/link';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { useTheme } from '../../../app/components/theme';
import {
  Menu,
  X,
  Sun,
  Moon,
  ShieldCheck,
  FileText,
  Sparkles,
  Fingerprint,
  LockKeyhole,
  CheckCircle2,
  ChevronDown,
  Building2,
  ClipboardCheck,
  Handshake,
  ArrowRight,
  PlayCircle,
} from 'lucide-react';
import IntakeParser from './IntakeParser';
import CommitmentSandbox, {
  type CommitmentSandboxHandle,
} from './CommitmentSandbox';
import ProductDemo from './ProductDemo';
import AssuraPayTemplateCarousel from './AssuraPayTemplateCarousel';
import { templates, templateText, type Template } from './templates';

const demoLink = '#book-demo';
const navigation = [
  ['Product demo', '#product-demo'],
  ['AI-native assistance', '#ai-native'],
  ['Solutions', '#solutions'],
  ['Industries', '#industries'],
  ['How it works', '#how-it-works'],
  ['Pilot & pricing', '#pricing'],
  ['Trust', '#trust'],
  ['FAQ', '#faq'],
];

const outcomes = [
  {
    id: 'buyer',
    role: 'Buyers',
    title: 'Get what you paid for.',
    detail:
      'Confirm that deliveries meet the order before approving the next step.',
    checks: [
      'Match quantities and specifications to the purchase order.',
      'Review photo proof, signed delivery dockets and invoice matches.',
      'Flag missing items before acceptance.',
    ],
    image: '/images/acquisition-tools.webp',
    alt: 'Buyer and tool supplier checking a cordless drill purchase',
    href: '/start?role=buyer',
    cta: 'Start as buyer',
  },
  {
    id: 'seller',
    role: 'Sellers',
    title: 'Deliver with payment confidence.',
    detail:
      'Document fulfillment and resolve acceptance issues before submitting an eligible claim.',
    checks: [
      'Capture timestamped photos and location evidence where required.',
      'Match packing slips, quantities and milestone sign-offs.',
      'Track review, eligibility and authorized settlement.',
    ],
    image: '/images/acquisition-delivery.webp',
    alt: 'Courier and workshop customer reviewing delivered tools',
    href: '/start?role=seller',
    cta: 'Start as seller',
  },
  {
    id: 'enterprise',
    role: 'Enterprises',
    title: 'Make every commitment count.',
    detail:
      'Connect procurement, fulfillment and approval teams around one commercial record.',
    checks: [
      'Lock scope, delivery milestones and acceptance criteria.',
      'Escalate missing proof and outstanding commitments.',
      'Record accountable approvals across teams.',
    ],
    image: '/images/acquisition-client.webp',
    alt: 'Procurement professional reviewing a tool invoice',
    href: '/contact?intent=demo&segment=enterprise',
    cta: 'Discuss enterprise use',
  },
  {
    id: 'finance',
    role: 'Finance teams',
    title: 'Know what you’re paying for.',
    detail:
      'Review certified work and eligible obligations before independent authorization.',
    checks: [
      'Reconcile accepted evidence, invoice and entitlement.',
      'Apply independent approval and funding checks.',
      'Trace eligible instructions to external reconciliation.',
    ],
    image: '/images/acquisition-client.webp',
    alt: 'Procurement professional matching documentation to a delivery',
    href: '/contact?intent=demo&segment=finance',
    cta: 'Discuss finance use',
  },
  {
    id: 'institution',
    role: 'Institutions',
    title: 'Verify the release record.',
    detail:
      'Review the authorization trail and provider-side settlement requirements.',
    checks: [
      'Inspect the signed authorization record.',
      'Verify funding and provider readiness independently.',
      'Reconcile provider acknowledgements with the commitment.',
    ],
    image: '/images/acquisition-client.webp',
    alt: 'Procurement professional reviewing commercial records',
    href: '/contact?intent=briefing&segment=institution',
    cta: 'Request a briefing',
  },
] as const;

function CustomerOutcomes() {
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = outcomes[index];
  function choose(position: number, focus = false) {
    setIndex(position);
    if (focus) tabRefs.current[position]?.focus();
  }
  useEffect(() => {
    function selectFromHash() {
      const position = outcomes.findIndex(
        (item) => location.hash === '#' + item.id,
      );
      if (position >= 0) {
        setIndex(position);
        document
          .getElementById('solutions')
          ?.scrollIntoView({ block: 'start' });
      }
    }
    selectFromHash();
    setReady(true);
    window.addEventListener('hashchange', selectFromHash);
    return () => window.removeEventListener('hashchange', selectFromHash);
  }, []);
  return (
    <section
      id="solutions"
      className="ap-section ap-container ap-outcomes"
      aria-labelledby="outcomes-title"
    >
      <div className="ap-section-heading">
        <div>
          <h2 id="outcomes-title">One shared workflow. Every role.</h2>
          <p>Different responsibilities, one commercial record.</p>
        </div>
      </div>
      <div
        className="ap-outcome-carousel"
        role="region"
        aria-label="Customer outcomes"
        data-role={current.id}
        data-ready={ready}
        data-persona={current.id === 'institution' ? 'compliance' : current.id}
      >
        <div
          className="ap-role-selectors"
          role="tablist"
          aria-label="Choose a role"
          onKeyDown={(event) => {
            const next =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? outcomes.length - 1
                  : event.key === 'ArrowRight'
                    ? (index + 1) % outcomes.length
                    : event.key === 'ArrowLeft'
                      ? (index + outcomes.length - 1) % outcomes.length
                      : null;
            if (next !== null) {
              event.preventDefault();
              choose(next, true);
            }
          }}
        >
          {outcomes.map((item, position) => (
            <button
              key={item.id}
              id={`role-tab-${item.id}`}
              ref={(node) => {
                tabRefs.current[position] = node;
              }}
              type="button"
              role="tab"
              aria-controls={item.id}
              aria-selected={index === position}
              disabled={!ready}
              tabIndex={index === position ? 0 : -1}
              onClick={() => choose(position)}
            >
              {item.role}
            </button>
          ))}
        </div>
        {outcomes.map((item, position) => (
          <div
            key={item.id}
            id={item.id}
            className="ap-outcome-slide"
            role="tabpanel"
            aria-labelledby={`role-tab-${item.id}`}
            tabIndex={0}
            hidden={index !== position}
          >
            <div className="ap-outcome-copy">
              <span className="ap-eyebrow">For {item.role}</span>
              <h3>{item.title}</h3>
              <p>{item.detail}</p>
              <ul className="ap-role-checklist">
                {item.checks.map((check) => (
                  <li key={check}>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    {check}
                  </li>
                ))}
              </ul>
              <Link href={item.href} className="ap-button ap-button-secondary">
                {item.cta} <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <img
              src={item.image}
              alt={item.alt}
              width={1536}
              height={1024}
              loading="lazy"
            />
          </div>
        ))}
      </div>
    </section>
  );
}

/** Only one optional stage occupies the canvas at a time; all stages remain reachable. */
function Cascade({
  id,
  items,
}: {
  id: string;
  items: { title: string; content: ReactNode }[];
}) {
  const [active, setActive] = useState<number | null>(0);
  return (
    <div className="ap-cascade">
      {items.map((item, index) => (
        <div
          className="ap-cascade-item"
          key={item.title}
          data-open={active === index}
        >
          <h3>
            <button
              type="button"
              id={`${id}-trigger-${index}`}
              aria-expanded={active === index}
              aria-controls={`${id}-panel-${index}`}
              onClick={() =>
                setActive((value) => (value === index ? null : index))
              }
            >
              <span className="ap-cascade-number">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span>{item.title}</span>
              <ChevronDown size={20} aria-hidden="true" />
            </button>
          </h3>
          <div
            id={`${id}-panel-${index}`}
            className="ap-cascade-panel"
            role="region"
            aria-labelledby={`${id}-trigger-${index}`}
            hidden={active !== index}
          >
            {item.content}
          </div>
        </div>
      ))}
    </div>
  );
}

function PurchaseStory({ openReview }: { openReview: () => void }) {
  const steps = [
    {
      title: 'Agree the purchase',
      detail:
        'Keep specifications, quantity, price and delivery terms together.',
      image: '/images/acquisition-tools.webp',
      alt: 'Buyer and hardware supplier reviewing a tool order',
    },
    {
      title: 'Verify what arrives',
      detail:
        'Match the delivered tools to the order and record supporting evidence.',
      image: '/images/acquisition-delivery.webp',
      alt: 'Courier and customer checking tools at a workshop',
    },
    {
      title: 'Review in AssuraPay',
      detail:
        'Review the agreement, evidence and invoice before an authorized payment decision.',
      image: '/images/acquisition-client.webp',
      alt: 'Procurement customer reviewing an invoice on a laptop',
    },
  ];
  return (
    <section
      id="purchase-story"
      className="ap-section ap-container"
      aria-labelledby="purchase-title"
    >
      <div className="ap-section-heading">
        <div>
          <h2 id="purchase-title">From the tool counter to the job site.</h2>
        </div>
        <p>
          Follow a sample commercial commitment from the order to the delivery
          review.
        </p>
      </div>
      <Cascade
        id="purchase-stage"
        items={steps.map((step, index) => ({
          title: step.title,
          content:
            index === 2 ? (
              <div className="ap-story-review">
                <div>
                  <span className="ap-eyebrow">Same commitment · AP-4092</span>
                  <h3>Review the order and matched evidence</h3>
                  <p>
                    Inspect the uploaded sample photo, quantities, geocode and
                    packing slip in the interactive workspace. Approval remains
                    a separate authorized step.
                  </p>
                  <button
                    type="button"
                    className="ap-button ap-button-primary"
                    onClick={openReview}
                  >
                    Open sample delivery review{' '}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
                <img
                  src="/images/acquisition-client.webp"
                  alt="Procurement professional checking an invoice"
                  width={1536}
                  height={1024}
                  loading="lazy"
                />
              </div>
            ) : (
              <div className="ap-story-stage">
                <img
                  src={step.image}
                  alt={step.alt}
                  width={1536}
                  height={1024}
                  loading="lazy"
                />
                <p>{step.detail}</p>
              </div>
            ),
        }))}
      />
      <p className="ap-story-note">
        Illustrative scenes, not real customers or live transactions.
      </p>
    </section>
  );
}

function IndustryOverview() {
  const industries = [
    [
      'Procurement',
      'Compare specifications, receiving evidence and the invoice against the agreed order.',
    ],
    [
      'Construction',
      'Confirm milestone delivery, inspections and acceptance before eligible payments.',
    ],
    [
      'Trade & distribution',
      'Track shipping, receipt and approved conditions across counterparties.',
    ],
    [
      'Infrastructure',
      'Keep complex obligations, approvals and completion records visible to authorized teams.',
    ],
  ];
  return (
    <section
      id="industries"
      className="ap-section ap-container ap-industries"
      aria-labelledby="industries-title"
    >
      <div>
        <span className="ap-eyebrow">Commercial challenges</span>
        <h2 id="industries-title">Confidence across industries.</h2>
      </div>
      <div className="ap-faq-list">
        {industries.map(([name, detail]) => (
          <details key={name}>
            <summary>
              {name}
              <ChevronDown size={18} aria-hidden="true" />
            </summary>
            <p>{detail}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function Governance() {
  const [mode, setMode] = useState<'ai' | 'human'>('ai');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  function tabKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 'ai'
        : event.key === 'End'
          ? 'human'
          : mode === 'ai'
            ? 'human'
            : 'ai';
    setMode(next);
    tabRefs.current[next === 'ai' ? 0 : 1]?.focus();
  }
  return (
    <section id="trust" className="ap-trust" aria-labelledby="trust-title">
      <div className="ap-container ap-trust-grid">
        <div className="ap-trust-copy">
          <span className="ap-eyebrow">AI-native intelligence · governed</span>
          <h2 id="trust-title">
            AI helps prepare.
            <br />
            <span>People authorize.</span>
          </h2>
          <p>
            Prepare agreements, flag evidence gaps and guide the next step.
            Authorized people remain responsible for acceptance and release.
          </p>
          <a
            className="ap-button ap-button-secondary ap-ai-preview-link"
            href="#ai-native"
          >
            Explore the advisory preview{' '}
            <ArrowRight size={15} aria-hidden="true" />
          </a>
          <div className="ap-trust-principles">
            <span>
              <ShieldCheck size={18} />
              Evidence before eligibility
            </span>
            <span>
              <Fingerprint size={18} />
              Named reviewers and timestamped sign-offs
            </span>
            <span>
              <Building2 size={18} />
              Independent release authorization
            </span>
          </div>
        </div>
        <div className="ap-governance-card">
          <div
            className="ap-governance-tabs"
            role="tablist"
            aria-label="Explore governance roles"
            onKeyDown={tabKeys}
          >
            {(['ai', 'human'] as const).map((value, index) => (
              <button
                key={value}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                id={`governance-${value}-tab`}
                role="tab"
                aria-controls="governance-panel"
                aria-selected={mode === value}
                tabIndex={mode === value ? 0 : -1}
                onClick={() => setMode(value)}
              >
                {value === 'ai' ? (
                  <Sparkles size={16} />
                ) : (
                  <Fingerprint size={16} />
                )}
                {value === 'ai' ? 'AI extraction' : 'Human authorization'}
              </button>
            ))}
          </div>
          <div
            id="governance-panel"
            role="tabpanel"
            aria-labelledby={`governance-${mode}-tab`}
            tabIndex={0}
            className="ap-governance-panel"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={mode}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
              >
                <span className="ap-governance-icon">
                  {mode === 'ai' ? (
                    <Sparkles size={27} />
                  ) : (
                    <Fingerprint size={27} />
                  )}
                </span>
                <h3>
                  {mode === 'ai'
                    ? 'A draft, never a decision.'
                    : 'The final call is yours.'}
                </h3>
                <p>
                  {mode === 'ai'
                    ? 'Extraction can suggest parties, milestones, and acceptance conditions. Every suggestion needs human review.'
                    : 'Authorized people review evidence and approve eligible release instructions. The financial provider executes the payment.'}
                </p>
                <ul>
                  {(mode === 'ai'
                    ? [
                        'Identify terms and potential gaps',
                        'Suggest a structured milestone plan',
                        'Flag uncertainty for human review',
                      ]
                    : [
                        'Confirm evidence and acceptance',
                        'Approve under the agreement’s controls',
                        'Retain a traceable authorization record',
                      ]
                  ).map((item) => (
                    <li key={item}>
                      <CheckCircle2 size={16} />
                      {item}
                    </li>
                  ))}
                </ul>
                <div className="ap-governance-boundary">
                  <LockKeyhole size={15} />
                  {mode === 'ai'
                    ? 'AI has no authority to release funds.'
                    : 'Approval is required; funding and provider checks still apply.'}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
        <div
          className="ap-security-badges"
          aria-label="Trust through accountability"
        >
          {[
            {
              title: 'Controlled access',
              detail:
                'Only authorized participants see and act on their assigned workspace records.',
              checks: ['Role-based permissions', 'Independent authorization'],
              icon: ShieldCheck,
            },
            {
              title: 'Evidence-backed review',
              detail:
                'Match delivery proof to order requirements, signed dockets and approved milestones.',
              checks: ['Photo and document review', 'Timestamped acceptance'],
              icon: ClipboardCheck,
            },
            {
              title: 'External settlement',
              detail:
                'Hand eligible, approved instructions to the authorized external provider.',
              checks: ['Recorded authorization', 'Provider reconciliation'],
              icon: Building2,
            },
          ].map(({ title, detail, checks, icon: Icon }) => (
            <article key={title} className="ap-trust-info">
              <Icon size={25} aria-hidden="true" />
              <h3>{title}</h3>
              <p>{detail}</p>
              <ul>
                {checks.map((check) => (
                  <li key={check}>
                    <CheckCircle2 size={15} aria-hidden="true" />
                    {check}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function PilotAndDemo() {
  const [pilotRole, setPilotRole] = useState('buyer');
  const [demoRole, setDemoRole] = useState('enterprise');
  return (
    <section
      id="pricing"
      className="ap-section ap-container ap-contact-choice"
      aria-labelledby="pricing-title"
    >
      <div className="ap-section-heading">
        <div>
          <span className="ap-eyebrow">Start with the right fit</span>
          <h2 id="pricing-title">A pilot shaped around your business.</h2>
        </div>
        <p>
          Explore the workflow first. Confirm pricing, integrations and approval
          requirements during qualification.
        </p>
      </div>
      <div className="ap-contact-grid">
        <article id="pilot-enquiry" aria-labelledby="pilot-heading">
          <h3 id="pilot-heading">Start a pilot enquiry</h3>
          <p>Choose the team that will use AssuraPay.</p>
          <label htmlFor="pilot-role">I am a</label>
          <select
            id="pilot-role"
            value={pilotRole}
            onChange={(event) => setPilotRole(event.target.value)}
          >
            {outcomes.map(({ id, role }) => (
              <option key={id} value={id}>
                {role}
              </option>
            ))}
          </select>
          <Link
            className="ap-button ap-button-primary"
            href={`/contact?intent=pilot&segment=${pilotRole}`}
          >
            Continue to pilot enquiry{' '}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </article>
        <article id="book-demo" aria-labelledby="demo-heading">
          <h3 id="demo-heading">Book a demo</h3>
          <p>Explore how AssuraPay fits your delivery and approval process.</p>
          <label htmlFor="demo-role">My team</label>
          <select
            id="demo-role"
            value={demoRole}
            onChange={(event) => setDemoRole(event.target.value)}
          >
            {outcomes.map(({ id, role }) => (
              <option key={id} value={id}>
                {role}
              </option>
            ))}
          </select>
          <Link
            className="ap-button ap-button-secondary"
            href={`/contact?intent=${demoRole === 'institution' ? 'briefing' : 'demo'}&segment=${demoRole}`}
          >
            {demoRole === 'institution'
              ? 'Request an institutional briefing'
              : 'Continue to demo enquiry'}{' '}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </article>
      </div>
    </section>
  );
}

export default function AssuraPayLanding() {
  const sandbox = useRef<CommitmentSandboxHandle>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(false);
  const desktopMenu = useRef<HTMLElement>(null);
  const desktopButton = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [text, setText] = useState(templateText(templates[0]));
  const menuButton = useRef<HTMLButtonElement>(null);
  /**
   * The theme is the document's, not this page's.
   *
   * It used to be `useState` here, written onto the `<div>` below, which is why a reader could choose
   * dark on this page and be handed a white screen on `/settlements`. `useTheme` writes `data-theme`
   * to `<html>` — where `globals.css` reads it — and mirrors it here, because the dark rules further
   * down `landing.css` are still scoped to this id for the handful of gradients that are not tokens.
   *
   * One consumer per page: `AppNavigation` renders its own `ThemeToggle` but returns null on `/`, so
   * this hook and that one never run in the same document.
   */
  const { theme, toggle: toggleTheme } = useTheme();
  useEffect(() => {
    function scroll() {
      setScrolled(window.scrollY > 16);
    }
    scroll();
    window.addEventListener('scroll', scroll, { passive: true });
    return () => window.removeEventListener('scroll', scroll);
  }, []);
  useEffect(() => {
    if (!desktopOpen && !menuOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!header.current?.contains(event.target as Node)) setMenuOpen(false);
      if (!desktopMenu.current?.contains(event.target as Node))
        setDesktopOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [desktopOpen, menuOpen]);
  function useTemplate(template: Template) {
    setText(templateText(template));
    document.getElementById('product')?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
      block: 'start',
    });
  }
  return (
    <MotionConfig reducedMotion="user">
      <div id="assurapay-landing" data-theme={theme} className="ap-landing">
        <a href="#main" className="ap-skip-link">
          Skip to content
        </a>
        <header
          ref={header}
          className={`site ap-header ${scrolled ? 'ap-header-scrolled' : ''}`}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && desktopOpen) {
              setDesktopOpen(false);
              desktopButton.current?.focus();
            } else if (event.key === 'Escape' && menuOpen) {
              setMenuOpen(false);
              menuButton.current?.focus();
            }
          }}
        >
          <div className="ap-container ap-header-inner">
            <Link href="/" className="ap-brand" aria-label="AssuraPay home">
              <img
                className="brand-symbol"
                src="/images/assurapay-symbol.png"
                alt=""
                width="29"
                height="40"
              />
              <span>
                Assura<span>Pay</span>
              </span>
            </Link>
            <nav
              ref={desktopMenu}
              className="ap-desktop-nav"
              aria-label="Main navigation"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget))
                  setDesktopOpen(false);
              }}
            >
              <a href="#how-it-works">How it works</a>
              <div className="ap-nav-disclosure">
                <button
                  ref={desktopButton}
                  type="button"
                  className="ap-nav-trigger"
                  aria-expanded={desktopOpen}
                  aria-controls="ap-explore-menu"
                  onClick={() => setDesktopOpen((value) => !value)}
                >
                  Explore <ChevronDown size={16} aria-hidden="true" />
                </button>
                <div
                  id="ap-explore-menu"
                  className="ap-nav-dropdown"
                  hidden={!desktopOpen}
                >
                  {navigation
                    .filter(([, href]) => href !== '#how-it-works')
                    .map(([label, href]) => (
                      <a
                        key={href}
                        href={href}
                        onClick={() => setDesktopOpen(false)}
                      >
                        {label}
                      </a>
                    ))}
                </div>
              </div>
            </nav>
            <div className="ap-header-actions">
              <button
                className="ap-icon-button ap-theme-toggle"
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              >
                {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
              </button>
              <Link className="ap-login" href="/auth/sign-in">
                Log in
              </Link>
              <Link
                href="/start"
                className="ap-button ap-button-primary ap-header-cta"
              >
                Start in 2 minutes
              </Link>
              <button
                ref={menuButton}
                className="ap-icon-button ap-menu-button"
                aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={menuOpen}
                aria-controls="ap-mobile-menu"
                onClick={() => setMenuOpen((value) => !value)}
              >
                {menuOpen ? <X size={21} /> : <Menu size={21} />}
              </button>
            </div>
          </div>
          {menuOpen && (
            <nav
              id="ap-mobile-menu"
              className="ap-mobile-nav"
              aria-label="Mobile navigation"
            >
              {navigation.map(([label, href]) => (
                <a key={href} href={href} onClick={() => setMenuOpen(false)}>
                  {label}
                </a>
              ))}
              <Link href="/start">Start in 2 minutes</Link>
              <a href={demoLink}>Book a 15-minute demo</a>
            </nav>
          )}
        </header>
        <main id="main" className="ap-main">
          <section className="ap-hero" aria-labelledby="hero-title">
            <div className="ap-container ap-hero-grid">
              <div className="ap-hero-copy">
                <span className="ap-hero-pill">
                  <Handshake size={17} aria-hidden="true" />
                  Commercial execution assurance
                </span>
                <h1 id="hero-title">
                  Verify delivery
                  <br />
                  before <span>money moves.</span>
                </h1>
                <p className="ap-hero-description">
                  Match what was promised to what was delivered. Make payment
                  decisions using photo proof, signed delivery records and
                  matched invoices—with governed, AI-native assistance.
                </p>
                <div className="ap-hero-buttons">
                  <Link href="/start" className="ap-button ap-button-primary">
                    Start in 2 minutes
                  </Link>
                  <a
                    className="ap-button ap-button-secondary"
                    href="#product-demo"
                  >
                    <PlayCircle size={19} aria-hidden="true" /> Watch demo
                  </a>
                </div>
                <p className="ap-hero-note">
                  Non-custodial · No live payments in sandbox.
                </p>
                <div className="ap-hero-metrics" aria-label="Platform model">
                  <div>
                    <strong>$0</strong>
                    <span>custody held</span>
                  </div>
                  <div>
                    <strong>5</strong>
                    <span>role lenses</span>
                  </div>
                  <div>
                    <strong>1</strong>
                    <span>shared audit record</span>
                  </div>
                </div>
              </div>
              <div className="ap-hero-visual">
                <img
                  className="ap-hero-photo"
                  src="/images/acquisition-tools.webp"
                  alt="A contractor and tool supplier reviewing a cordless drill purchase"
                  width={1536}
                  height={1024}
                  fetchPriority="high"
                />
                <CommitmentSandbox ref={sandbox} />
              </div>
            </div>
          </section>
          <ProductDemo />
          <section
            id="benefits"
            className="ap-section ap-container"
            aria-labelledby="benefits-title"
          >
            <div className="ap-section-heading">
              <div>
                <h2 id="benefits-title">
                  Less uncertainty. More forward momentum.
                </h2>
              </div>
            </div>
            <div className="ap-benefit-grid">
              <article>
                <FileText size={25} aria-hidden="true" />
                <h3>Fewer costly disputes</h3>
                <p>
                  Resolve mismatched quantities and missing items before they
                  become invoice conflicts.
                </p>
              </article>
              <article>
                <ClipboardCheck size={25} aria-hidden="true" />
                <h3>Faster payment decisions</h3>
                <p>
                  Keep receipts, photos and acceptance records together instead
                  of chasing approvals.
                </p>
              </article>
              <article>
                <ShieldCheck size={25} aria-hidden="true" />
                <h3>Stronger counterparty confidence</h3>
                <p>
                  Give both sides a shared record of what was ordered, what
                  arrived and what remains outstanding.
                </p>
              </article>
            </div>
          </section>
          <CustomerOutcomes />
          <section
            id="how-it-works"
            className="ap-section ap-container"
            aria-labelledby="process-title"
          >
            <div className="ap-section-heading ap-process-heading">
              <div>
                <span className="ap-eyebrow">From agreement to assurance</span>
                <h2 id="process-title">Agree. Deliver. Settle.</h2>
              </div>
              <p>
                Three checkpoints turn a commercial promise into a verified,
                payable event.
              </p>
            </div>
            <Cascade
              id="workflow-stage"
              items={[
                {
                  title: 'Agree the terms.',
                  content: (
                    <p>
                      Lock the order, price, delivery milestones, evidence
                      requirements and acceptance terms.
                    </p>
                  ),
                },
                {
                  title: 'Define and verify delivery.',
                  content: (
                    <p>
                      Capture photos, signed receipts, location proof and
                      milestone sign-offs. Match them to the agreed acceptance
                      conditions.
                    </p>
                  ),
                },
                {
                  title: 'Authorize settlement.',
                  content: (
                    <p>
                      Review the evidence, record acceptance and authorize an
                      eligible release for your financial provider to execute.
                    </p>
                  ),
                },
              ]}
            />
          </section>
          <PurchaseStory
            openReview={() => sandbox.current?.openBuyerReview()}
          />
          <IndustryOverview />
          <div className="ap-template-section">
            <AssuraPayTemplateCarousel onUseTemplate={useTemplate} />
          </div>
          <section
            className="ap-section ap-container ap-intake-section"
            aria-labelledby="intake-title"
          >
            <div>
              <span className="ap-eyebrow">Interactive product preview</span>
              <h2 id="intake-title">Start with the agreement you have.</h2>
              <p>
                Try a sample or parse a text export in your browser. Review the
                draft before taking the next step.
              </p>
              <p className="ap-story-note">
                Preview only. Nothing is uploaded or saved as a live agreement.
              </p>
            </div>
            <IntakeParser text={text} onTextChange={setText} />
          </section>
          <section
            className="ap-section ap-container ap-boundary"
            aria-labelledby="boundary-title"
          >
            <div className="ap-section-heading">
              <div>
                <span className="ap-eyebrow">Trust & architecture</span>
                <h2 id="boundary-title">
                  The verification layer sits outside the money.
                </h2>
              </div>
              <p>
                AssuraPay verifies commercial conditions; an approved external
                provider executes settlement.
              </p>
            </div>
            <div className="ap-boundary-grid">
              <article>
                <h3>AssuraPay · no funds</h3>
                <ol>
                  <li>Mutual terms lock</li>
                  <li>Evidence verification</li>
                  <li>Governed release attestation</li>
                </ol>
              </article>
              <div className="ap-boundary-arrow">
                <LockKeyhole size={22} />
                <small>Signed instruction only</small>
                <ArrowRight size={22} />
              </div>
              <article>
                <h3>External settlement</h3>
                <ul>
                  <li>Approved commercial banks</li>
                  <li>Licensed escrow providers</li>
                  <li>Treasury & payment APIs</li>
                </ul>
              </article>
            </div>
            <p className="ap-story-note">
              Provider support is subject to integration, approval and
              readiness.
            </p>
          </section>
          <section
            id="onboarding"
            className="ap-section ap-container ap-pricing"
            aria-labelledby="onboarding-title"
          >
            <div>
              <span className="ap-eyebrow">Effortless setup</span>
              <h2 id="onboarding-title">
                Start in minutes. Connect providers when ready.
              </h2>
              <ol className="ap-onboarding-steps">
                <li>
                  <strong>Choose your role</strong> — Buyer or seller view
                </li>
                <li>
                  <strong>Explore a commitment</strong> — Try the safe sandbox
                </li>
                <li>
                  <strong>Prepare for pilot</strong> — Arrange access and
                  approved settlement rails
                </li>
              </ol>
            </div>
            <Link href="/start" className="ap-button ap-button-primary">
              Start in 2 minutes
            </Link>
          </section>
          <Governance />
          <PilotAndDemo />
          <section
            id="faq"
            className="ap-section ap-container ap-faq"
            aria-labelledby="faq-title"
          >
            <div>
              <span className="ap-eyebrow">A few things, made clear</span>
              <h2 id="faq-title">Frequently asked questions.</h2>
              <p>
                Know how the agreement, approval, and payment boundaries work.
              </p>
            </div>
            <div className="ap-faq-list">
              {[
                [
                  'Does AssuraPay hold my money?',
                  'No. AssuraPay structures agreements, records evidence and approvals, and prepares governed payment instructions. Funds stay with licensed financial providers. Availability depends on your provider and arrangement.',
                ],
                [
                  'How does the sandbox and pilot access work?',
                  'The interactive example runs entirely in your browser with sample records. Create an account when you are ready to explore your workspace. A live pilot requires verified access and approved providers.',
                ],
                [
                  'Can one workspace support all five stakeholder views?',
                  'The views present the same scoped commercial workflow. Actual permissions and agreement relationships, not selected views, govern access.',
                ],
                [
                  'Can we customize approval matrices and tolerances?',
                  'Governed approval and policy configuration is handled by authorized workspace teams. Confirm your specific requirements during pilot qualification.',
                ],
                [
                  'How do external payment providers connect?',
                  'AssuraPay sends governed instructions only after required authorization. Approved providers execute on their rails, subject to integration and readiness.',
                ],
                [
                  'Can AI approve a payment?',
                  'No. AI can help prepare a draft or identify terms for review. Authorized people must accept the work and authorize eligible payment instructions. The financial provider remains responsible for execution.',
                ],
                [
                  'What can I try on this page?',
                  'Upload a TXT, MD, CSV, or JSON text export, paste agreement text, or load a sample. The local parser recognizes labeled parties, USD amounts, and milestone lines. Carousel states are illustrative. Nothing is uploaded, saved as a real agreement, or paid.',
                ],
              ].map(([question, answer]) => (
                <details key={question}>
                  <summary>
                    {question}
                    <ChevronDown size={18} />
                  </summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </section>
          <section className="ap-final-cta">
            <div className="ap-container">
              <span className="ap-eyebrow">Move forward, on the same page</span>
              <h2>Make better business your next move.</h2>
              <p>Start with clear commitments and evidence-backed decisions.</p>
              <div className="ap-hero-buttons">
                <Link href="/start" className="ap-button ap-button-primary">
                  Start in 2 minutes
                </Link>
                <a href={demoLink} className="ap-button ap-button-secondary">
                  Book a 15-minute demo
                </a>
              </div>
            </div>
          </section>
        </main>
        <footer className="ap-footer ap-container">
          <div className="ap-footer-top">
            <div>
              <Link href="/" className="ap-brand" aria-label="AssuraPay home">
                <img
                  src="/images/assurapay-symbol.png"
                  alt=""
                  width="25"
                  height="34"
                />
                <span>
                  Assura<span>Pay</span>
                </span>
              </Link>
              <p>
                Commercial assurance from agreement through authorized
                settlement.
              </p>
            </div>
            <nav aria-label="Footer product navigation">
              <strong>Explore</strong>
              <a href="#product-demo">Product demo</a>
              <a href="#ai-native">AI-native assistance</a>
              <a href="#how-it-works">How it works</a>
              <a href="#solutions">Solutions</a>
              <a href="#industries">Industries</a>
              <a href="#pricing">Pilot & pricing</a>
              <a href="#trust">Trust & security</a>
              <a href="#onboarding">Onboarding</a>
              <a href="#faq">FAQ</a>
            </nav>
            <nav aria-label="Footer company navigation">
              <strong>Roles</strong>
              <a href="#buyer">For buyers</a>
              <a href="#seller">For sellers</a>
              <a href="#enterprise">For enterprises</a>
              <a href="#finance">For finance teams</a>
              <a href="#institution">For institutions</a>
              <strong>Get in touch</strong>
              <a href="#pilot-enquiry">Start a pilot enquiry</a>
              <a href={demoLink}>Book a 15-minute demo</a>
              <a href="mailto:hello@assurapay.com">hello@assurapay.com</a>
              <Link href="/start">Open your workspace</Link>
            </nav>
          </div>
          <div className="ap-footer-bottom">
            <span>
              © {new Date().getFullYear()} AssuraPay. Non-custodial · No live
              payments in sandbox.
            </span>
            <div>
              <Link href="/legal">Legal policies</Link>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
