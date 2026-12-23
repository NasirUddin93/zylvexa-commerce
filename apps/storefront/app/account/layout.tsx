import Link from 'next/link';
import type { ReactNode } from 'react';
import { SignOut } from '@/features/account/sign-out';

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-8 md:grid-cols-4">
      <nav aria-label="Account" className="flex flex-wrap gap-4 text-sm md:flex-col md:gap-2">
        <Link href="/account">Profile</Link>
        <Link href="/account/orders">Orders</Link>
        <Link href="/account/addresses">Addresses</Link>
        <SignOut />
      </nav>
      <div className="space-y-6 md:col-span-3">{children}</div>
    </div>
  );
}
