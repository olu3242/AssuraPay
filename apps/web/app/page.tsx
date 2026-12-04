import type { Metadata } from 'next';
import { ConversionLanding } from './components/conversion-landing';

export const metadata: Metadata = {
  title: 'AssuraPay | Do business with confidence.',
  description:
    'Protect commercial commitments, verify delivery and connect payments to agreed outcomes. Explore a qualified AssuraPay pilot.',
};

export default function Home() {
  return <ConversionLanding />;
}
