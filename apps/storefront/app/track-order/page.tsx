import type { Metadata } from 'next';
import { ComingSoon } from '@/components/coming-soon';

export const metadata: Metadata = { title: 'Track your order', robots: { index: false } };

export default function Page() {
  return <ComingSoon title="Track your order" phase={5} />;
}
