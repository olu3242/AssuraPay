'use client';
import Link from 'next/link';
import { useTheme } from './theme';
import { ConversionConsent } from './conversion-consent';
import { ProductCarousel } from './product-carousel';
const outcomes = [
  {
    name: 'Buyers',
    title: 'Get what you paid for.',
    text: 'Set clear delivery expectations and review the evidence before an authorized payment.',
    segment: 'buyer',
    color: '#1D4ED8',
  },
  {
    name: 'Sellers',
    title: 'Deliver with payment confidence.',
    text: 'Make your commitments clear. Show what you delivered and keep payment conversations grounded in evidence.',
    segment: 'seller',
    color: '#047857',
  },
  {
    name: 'Enterprises',
    title: 'Make every commitment count.',
    text: 'Give your teams one clear view of obligations, delivery and accountable decisions.',
    segment: 'enterprise',
    color: '#4338CA',
  },
  {
    name: 'Finance teams',
    title: 'Know what you’re paying for.',
    text: 'See payment obligations, approvals and settlement records together.',
    segment: 'finance',
    color: '#0E7490',
  },
];
export function ConversionLanding() {
  const { theme, toggle } = useTheme();
  return (
    <div id="assurapay-landing" data-theme={theme} className="conversion-site">
      <header className="conversion-nav">
        <Link className="conversion-brand" href="/" aria-label="AssuraPay home">
          <img
            src="/images/assurapay-symbol.png"
            alt=""
            width="36"
            height="49"
          />
          <strong>
            Assura<span>Pay</span>
          </strong>
        </Link>
        <nav aria-label="Public navigation">
          <details>
            <summary>Solutions</summary>
            <div>
              {outcomes.map((item) => (
                <Link
                  key={item.segment}
                  href={`/contact?intent=pilot&segment=${item.segment}`}
                >
                  For {item.name.toLowerCase()}
                </Link>
              ))}
              <Link href="/contact?intent=briefing&segment=institution">
                For institutions
              </Link>
            </div>
          </details>
          <a href="#industries">Industries</a>
          <a href="#how-it-works">How it works</a>
          <a href="#pricing">Pricing</a>
          <a href="#trust">Trust</a>
        </nav>
        <div>
          <details
            className="conversion-mobile-menu"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}
          >
            <summary>Menu</summary>
            <nav aria-label="Mobile navigation">
              <a href="#industries">Industries</a>
              <a href="#how-it-works">How it works</a>
              <a href="#pricing">Pricing</a>
              <a href="#trust">Trust</a>
              <Link href="/contact?intent=demo&segment=enterprise">
                Book a demo
              </Link>
            </nav>
          </details>
          <Link href="/auth/sign-in">Log in</Link>
          <Link
            className="button button--primary"
            href="/contact?intent=pilot&segment=buyer"
          >
            Get started
          </Link>
          <button
            type="button"
            onClick={toggle}
            aria-label={
              theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
            }
            data-testid="theme-toggle"
          >
            {theme === 'dark' ? '☀' : '◐'}
          </button>
        </div>
      </header>
      <main>
        <section className="conversion-hero">
          <div>
            <p className="eyebrow">Business without uncertainty</p>
            <h1>
              Do business
              <br />
              with <em>confidence.</em>
            </h1>
            <p className="conversion-lead">
              Protect commercial commitments, verify delivery and connect
              payments to agreed outcomes.
            </p>
            <div className="conversion-actions">
              <Link
                className="button button--primary"
                href="/contact?intent=pilot&segment=buyer"
              >
                Get started →
              </Link>
              <Link
                className="button button--secondary"
                href="/contact?intent=demo&segment=enterprise"
              >
                Book a demo
              </Link>
            </div>
            <p className="conversion-note">
              Pilot enquiries open · For businesses, suppliers and enterprise
              teams
            </p>
          </div>
          <div
            className="conversion-preview"
            aria-label="Illustrative delivery review"
          >
            <div className="preview-title">
              <span className="preview-dot" />
              Delivery review <span>Illustration</span>
            </div>
            <p>Equipment delivery</p>
            <h2>Clarity at every step.</h2>
            <ol>
              <li>
                <span>01</span>
                <div>
                  <strong>Expectations agreed</strong>
                  <p>Everyone knows what success looks like.</p>
                </div>
                <b>✓</b>
              </li>
              <li>
                <span>02</span>
                <div>
                  <strong>Delivery reviewed</strong>
                  <p>Evidence supports the decision.</p>
                </div>
                <b>✓</b>
              </li>
              <li>
                <span>03</span>
                <div>
                  <strong>Payment awaits authorization</strong>
                  <p>The right people stay in control.</p>
                </div>
                <b>○</b>
              </li>
            </ol>
            <p className="conversion-note">
              Product illustration · No live transaction or customer data
            </p>
          </div>
        </section>
        <section className="conversion-section" id="benefits">
          <p className="eyebrow">Good business starts with trust</p>
          <h2>
            Less uncertainty.
            <br />
            More forward momentum.
          </h2>
          <div className="conversion-benefits">
            <article>
              <span>↔</span>
              <h3>Agree with clarity</h3>
              <p>
                Bring expectations, responsibilities and delivery requirements
                into the same conversation.
              </p>
            </article>
            <article>
              <span>✓</span>
              <h3>See the evidence</h3>
              <p>
                Review what was delivered against what was agreed, with an
                accountable decision trail.
              </p>
            </article>
            <article>
              <span>→</span>
              <h3>Move business forward</h3>
              <p>
                Reduce avoidable disputes and make authorized payment decisions
                with better information.
              </p>
            </article>
          </div>
        </section>
        <section className="conversion-section outcome-section">
          <p className="eyebrow">Built around your business</p>
          <ProductCarousel label="Customer outcomes">
            {outcomes.map((item) => (
              <article
                key={item.segment}
                id={item.segment}
                className="outcome-card"
                style={{ borderColor: item.color }}
              >
                <div>
                  <p className="eyebrow" style={{ color: item.color }}>
                    For {item.name.toLowerCase()}
                  </p>
                  <h2>{item.title}</h2>
                  <p>{item.text}</p>
                  <Link
                    className="button button--primary"
                    style={{ background: item.color }}
                    href={`/contact?intent=pilot&segment=${item.segment}`}
                  >
                    Explore {item.name.toLowerCase()} →
                  </Link>
                </div>
                <div className="outcome-visual" aria-hidden="true">
                  <span>Clear expectations</span>
                  <span>Visible delivery</span>
                  <span>Accountable decisions</span>
                </div>
              </article>
            ))}
          </ProductCarousel>
        </section>
        <section className="conversion-section" id="how-it-works">
          <p className="eyebrow">Business made simpler</p>
          <h2>Agree. Deliver. Settle.</h2>
          <div className="conversion-journey">
            {[
              [
                '01',
                'Agree',
                'Define what you and your business partner expect.',
              ],
              [
                '02',
                'Deliver',
                'Track commitments and confirm the agreed outcomes.',
              ],
              [
                '03',
                'Settle',
                'Complete authorized payments through external providers.',
              ],
            ].map(([number, title, text]) => (
              <article key={number}>
                <span>{number}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="conversion-section" id="industries">
          <p className="eyebrow">Real commercial challenges</p>
          <h2>Confidence across industries.</h2>
          <div className="conversion-industries">
            {[
              [
                'Procurement',
                'Make delivery expectations clear before you commit.',
              ],
              [
                'Construction',
                'Bring milestones, inspection and progress into focus.',
              ],
              [
                'Trade & distribution',
                'Keep suppliers and buyers aligned on delivery.',
              ],
              [
                'Infrastructure',
                'Coordinate complex commitments with accountable oversight.',
              ],
            ].map(([title, text]) => (
              <details key={title}>
                <summary>
                  {title}
                  <span>＋</span>
                </summary>
                <p>{text}</p>
                <Link href="/contact?intent=demo&segment=enterprise">
                  Discuss your use case →
                </Link>
              </details>
            ))}
          </div>
        </section>
        <section className="conversion-section conversion-trust" id="trust">
          <p className="eyebrow">Trust through accountability</p>
          <h2>
            Better visibility.
            <br />
            Clear responsibility.
          </h2>
          <p>
            Access controls, reviewable evidence and recorded decisions help
            your team stay accountable. Financial providers handle payments;
            AssuraPay does not hold customer funds.
          </p>
          <div className="conversion-benefits">
            <article>
              <h3>Controlled access</h3>
              <p>
                Workspaces and permissions govern access to business records.
              </p>
            </article>
            <article>
              <h3>Evidence-backed review</h3>
              <p>
                Bring supporting evidence into delivery and approval decisions.
              </p>
            </article>
            <article>
              <h3>External settlement</h3>
              <p>
                Provider availability and approved arrangements determine
                settlement options. Live payments are not enabled in the pilot.
              </p>
            </article>
          </div>
        </section>
        <section className="conversion-section" id="pricing">
          <p className="eyebrow">Start with the right fit</p>
          <h2>A pilot shaped around your business.</h2>
          <p>
            Discuss your team, transaction needs and delivery requirements.
            Pricing and available integrations are confirmed during
            qualification.
          </p>
          <Link
            className="button button--primary"
            href="/contact?intent=demo&segment=enterprise"
          >
            Discuss a pilot
          </Link>
        </section>
        <section className="conversion-section conversion-faq" id="faq">
          <p className="eyebrow">Your questions, answered</p>
          <h2>Before you get started.</h2>
          {[
            [
              'Can I start making payments today?',
              'The current programme is a pilot. Access and integrations are qualified before financial execution is made available.',
            ],
            [
              'Does AssuraPay hold my funds?',
              'No. Payment and institutional custody arrangements belong to approved external providers.',
            ],
            [
              'Who is AssuraPay for?',
              'Buyers, suppliers, businesses and enterprise teams managing commercial commitments and delivery.',
            ],
            [
              'Can we use our own approval process?',
              'We review your process during onboarding and configure it within the platform’s mandatory controls.',
            ],
            [
              'How do I request access?',
              'Use the pilot enquiry form. Your request is recorded for qualification; it does not open a payment account or guarantee acceptance.',
            ],
          ].map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>
        <section className="conversion-final">
          <p className="eyebrow">
            Your next commitment deserves more confidence
          </p>
          <h2>
            Make better business
            <br />
            your next move.
          </h2>
          <Link
            className="button button--primary"
            href="/contact?intent=pilot&segment=buyer"
          >
            Get started with AssuraPay →
          </Link>
        </section>
      </main>
      <footer className="conversion-footer">
        <div>
          <strong>AssuraPay</strong>
          <p>Business with confidence.</p>
        </div>
        <div>
          <h3>Solutions</h3>
          {outcomes.map((item) => (
            <Link
              key={item.segment}
              href={`/contact?intent=pilot&segment=${item.segment}`}
            >
              For {item.name.toLowerCase()}
            </Link>
          ))}
        </div>
        <div>
          <h3>Resources</h3>
          <a href="#how-it-works">How it works</a>
          <a href="#trust">Trust & security</a>
          <a href="#faq">FAQs</a>
          <Link href="/contact?intent=contact&segment=enterprise">
            Contact sales
          </Link>
        </div>
        <div>
          <h3>Get in touch</h3>
          <Link href="/contact?intent=demo&segment=enterprise">
            Book a demo
          </Link>
          <Link href="/contact?intent=briefing&segment=institution">
            Request a briefing
          </Link>
          <Link href="/auth/sign-in">Log in</Link>
          <p>Pilot availability is subject to qualification.</p>
        </div>
        <ConversionConsent />
      </footer>
    </div>
  );
}
