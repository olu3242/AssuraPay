import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import './globals.css';
import './components/conversion.css';
import './components/iconography.css';
import { THEME_BOOTSTRAP } from './components/theme-contract';
export const metadata: Metadata = {
  title: 'AssuraPay',
  description:
    'Protect commercial commitments, verify delivery and connect payments to agreed outcomes.',
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
