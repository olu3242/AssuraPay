'use client';
import { useEffect, useRef, type ReactNode } from 'react';
export function IconReveal({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (
      !root.current ||
      matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !('IntersectionObserver' in window)
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            entry.target.classList.add('icon-visible');
            observer.unobserve(entry.target);
          }
      },
      { threshold: 0.15 },
    );
    for (const node of root.current.querySelectorAll('[data-icon-reveal]'))
      observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={root} className="icon-reveal-root">
      {children}
    </div>
  );
}
