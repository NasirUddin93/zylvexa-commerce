import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/features/account/auth-form';
import { getProfile } from '@/lib/customer';
import { safePath } from '@/lib/safe-path';

export const metadata: Metadata = { title: 'Create an account', robots: { index: false } };

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function RegisterPage({ searchParams }: Props) {
  const next = safePath((await searchParams).next);
  if (await getProfile()) redirect(next);
  return <AuthForm mode="register" next={next} />;
}
