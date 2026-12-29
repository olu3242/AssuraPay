import Link from 'next/link';
import { ArrowRight, PlayCircle } from 'lucide-react';

/** Same-origin static media, no tracking, third-party player, or autoplay. */
export default function ProductDemo() {
  return (
    <section
      id="product-demo"
      className="ap-section ap-container ap-product-demo"
      aria-labelledby="product-demo-title"
    >
      <div className="ap-demo-copy">
        <span className="ap-eyebrow">Product demo · 1:09</span>
        <h2 id="product-demo-title">See AssuraPay in action.</h2>
        <p>
          Follow one commercial commitment from agreement to delivery evidence,
          independent authorization and simulated external settlement.
        </p>
        <a className="ap-button ap-button-primary" href="#commitment-sandbox">
          Try the interactive sandbox{' '}
          <ArrowRight size={16} aria-hidden="true" />
        </a>
        <Link className="ap-demo-secondary" href="/contact?intent=demo">
          Book a 15-minute demo <ArrowRight size={15} aria-hidden="true" />
        </Link>
        <small>
          <PlayCircle size={15} aria-hidden="true" /> English narration and
          built-in captions. No real funds move.
        </small>
      </div>
      <div className="ap-demo-media">
        <video
          data-testid="product-demo-video"
          aria-label="AssuraPay product demonstration, 69 seconds"
          controls
          playsInline
          preload="none"
          poster="/media/assurapay-product-demo.webp"
          width={1280}
          height={720}
        >
          <source src="/media/assurapay-product-demo.mp4" type="video/mp4" />
          Your browser does not support this video.{' '}
          <a href="/media/assurapay-product-demo.mp4">Open the MP4 video.</a>
        </video>
        <details className="ap-demo-transcript">
          <summary>Read the video transcript</summary>
          <p>
            A commercial promise should not become a payment until delivery is
            proven. Meet AssuraPay. Buyers and sellers share one commitment.
            Agree on the specification, delivery terms, and the evidence
            required. Every stakeholder works from the same record, with
            controls for their role.
          </p>
          <p>
            In the seller’s workspace, the sandbox demonstrates a geocoded
            delivery check-in, a sample photo, packing slip matching, and
            optional shipment tracking. Automated checks flag incorrect
            quantities, missing evidence, or a location outside the agreed zone.
            An exception blocks the next step until the required evidence is
            resolved.
          </p>
          <p>
            The buyer reviews the evidence. Acceptance makes the commitment
            eligible for independent financial authorization. An approved
            external provider executes settlement. This sandbox simulates the
            process and records an audit trail. AssuraPay holds no funds.
          </p>
          <p>
            AssuraPay. Verify delivery before money moves. Explore the
            interactive sandbox. Start in two minutes.
          </p>
        </details>
      </div>
    </section>
  );
}
