import type { Metadata } from 'next';
import { ComingSoon } from '@/components/coming-soon';

export const metadata: Metadata = { title: 'Your orders', robots: { index: false } };

export default function Page() {
  return <ComingSoon title="Your orders" phase={5} />;
}
