import Link from 'next/link';
import { LeadForm } from '../components/lead-form';
export default function ContactPage() {
  return (
    <main className="shell">
      <p className="eyebrow">AssuraPay enquiries</p>
      <Link href="/">← AssuraPay home</Link>
      <LeadForm />
    </main>
  );
}
