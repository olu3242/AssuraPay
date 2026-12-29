'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { scopedGet } from './scoped-fetch';
import { PERSONA_THEMES, personaPresentation } from '../../lib/product-model';
export function PersonaThemeProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener('assurapay-workspace-changed', refresh);
    return () =>
      window.removeEventListener('assurapay-workspace-changed', refresh);
  }, []);
  useEffect(() => {
    let cancelled = false;
    void scopedGet<{
      workspaces: string[];
      branding: {
        persona: string;
        primary: string;
        hover: string;
        soft: string;
      }[];
    }>('/api/v1/product-context').then((result) => {
      if (cancelled || result.kind !== 'ok') return;
      // An explicit view is a presentation choice, not a permission grant.
      // A founding administrator viewing the buyer or seller page must not
      // have that page's theme overwritten with the admin palette.
      const persona = personaPresentation(path, result.value.workspaces);
      if (!persona) return;
      const theme = PERSONA_THEMES[persona as keyof typeof PERSONA_THEMES];
      if (!theme) return;
      const custom = result.value.branding.find(
        (row) => row.persona === persona && result.value.workspaces.includes(persona),
      );
      const chosen = custom ?? theme;
      const root = document.documentElement;
      root.dataset.persona = persona;
      root.style.setProperty('--ap-accent', chosen.primary);
      root.style.setProperty('--ap-accent-hover', chosen.hover);
      root.style.setProperty('--ap-persona-soft', chosen.soft);
      root.style.setProperty('--ap-chart-accent', chosen.primary);
      for (const shell of document.querySelectorAll<HTMLElement>(
        'main[data-persona]',
      )) {
        if (!custom || shell.dataset.persona !== persona) continue;
        shell.style.setProperty('--ap-accent', chosen.primary);
        shell.style.setProperty('--ap-accent-hover', chosen.hover);
        shell.style.setProperty('--ap-persona-soft', chosen.soft);
      }
    });
    return () => {
      cancelled = true;
      const root = document.documentElement;
      delete root.dataset.persona;
      for (const key of [
        '--ap-accent',
        '--ap-accent-hover',
        '--ap-persona-soft',
        '--ap-chart-accent',
      ]) {
        root.style.removeProperty(key);
        for (const shell of document.querySelectorAll<HTMLElement>('main[data-persona]'))
          shell.style.removeProperty(key);
      }
    };
  }, [path, revision]);
  return <>{children}</>;
}
