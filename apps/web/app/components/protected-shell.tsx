import type { ReactNode } from 'react';
import { AppNavigation } from './app-navigation';
import { PersonaThemeProvider } from './persona-theme-provider';
export function ProtectedShell({ children }: { children: ReactNode }) {
  return (
    <PersonaThemeProvider>
      <AppNavigation />
      {children}
    </PersonaThemeProvider>
  );
}
