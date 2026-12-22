import type { Metadata } from 'next';
import { ComingSoon } from '@/components/coming-soon';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };

export default function Page() {
  return <ComingSoon title="Checkout" phase={5} />;
}
