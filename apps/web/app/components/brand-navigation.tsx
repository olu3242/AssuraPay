import Link from 'next/link';
import type { ReactNode, ComponentPropsWithRef } from 'react';

/** Shared brand header; public recipients need no workspace or product-model imports. */
export function BrandNavigation({
  children,
  ...props
}: { children: ReactNode } & ComponentPropsWithRef<'header'>) {
  return (
    <header className="app-navigation" data-testid="app-navigation" {...props}>
      <Link href="/" className="app-brand" aria-label="AssuraPay home">
        <img src="/images/assurapay-symbol.png" width="40" height="55" alt="" />
        <strong>
          Assura<span>Pay</span>
        </strong>
      </Link>
      {children}
    </header>
  );
}
