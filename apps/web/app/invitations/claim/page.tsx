import type { Metadata } from 'next';
import { InvitationRecipient } from '../../components/invitation-recipient';
import Link from 'next/link';
import { BrandNavigation } from '../../components/brand-navigation';
import { ThemeToggle } from '../../components/theme';
export const metadata: Metadata = {
  title: 'Your commercial invitation | AssuraPay',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export default function InvitationPage() {
  return (
    <>
      <BrandNavigation>
        <div className="app-navigation__actions">
          <Link
            className="button button--secondary"
            href="/auth/sign-in?next=/invitations/claim"
          >
            Sign in
          </Link>
          <ThemeToggle />
        </div>
      </BrandNavigation>
      <InvitationRecipient />
    </>
  );
}
