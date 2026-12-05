import Link from 'next/link';
import { BusinessIcon } from '../components/business-icon';
import { LeadForm } from '../components/lead-form';
export default function ContactPage() {
  return (
    <main className="shell">
      <p className="eyebrow">AssuraPay enquiries</p>
      <Link href="/" className="icon-label">
        <BusinessIcon name="home" size="sm" />
        AssuraPay home
      </Link>
      <LeadForm />
    </main>
  );
}
