import type { ReactNode } from 'react';

/** Every application route uses the same page hierarchy. The public landing keeps its own hero. */
export function PageIntro({
  category,
  title,
  children,
  variant = 'default',
}: {
  category: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  variant?: 'default' | 'workspace';
}) {
  return (
    <div className="page-intro" data-variant={variant}>
      <p className="eyebrow">{category}</p>
      <h1>{title}</h1>
      {children != null && <p className="lead">{children}</p>}
    </div>
  );
}
