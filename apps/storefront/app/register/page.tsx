import type { Metadata } from 'next';
import { ComingSoon } from '@/components/coming-soon';

export const metadata: Metadata = { title: 'Create an account', robots: { index: false } };

export default function Page() {
  return <ComingSoon title="Create an account" phase={5} />;
}
