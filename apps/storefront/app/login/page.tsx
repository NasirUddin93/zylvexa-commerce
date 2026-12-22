import type { Metadata } from 'next';
import { ComingSoon } from '@/components/coming-soon';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } };

export default function Page() {
  return <ComingSoon title="Sign in" phase={5} />;
}
