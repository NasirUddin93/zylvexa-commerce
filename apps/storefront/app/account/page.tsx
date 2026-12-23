import type { Metadata } from 'next';
import { PasswordForm } from '@/features/account/password-form';
import { ProfileForm } from '@/features/account/profile-form';
import { getProfile, orSignIn } from '@/lib/customer';

export const metadata: Metadata = { title: 'Your account', robots: { index: false } };

export default async function AccountPage() {
  const profile = orSignIn(await getProfile(), '/account');
  return (
    <>
      <h1 className="text-2xl font-bold">Your account</h1>
      <ProfileForm profile={profile} />
      <PasswordForm />
    </>
  );
}
