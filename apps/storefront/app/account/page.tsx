import type { Metadata } from 'next';
import { ComingSoon } from '@/components/coming-soon';

export const metadata: Metadata = { title: 'Your account', robots: { index: false } };

export default function Page() {
  return <ComingSoon title="Your account" phase={5} />;
}
