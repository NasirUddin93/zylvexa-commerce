import type { Metadata } from 'next';
import { TrackForm } from '@/features/orders/track-form';

export const metadata: Metadata = { title: 'Track your order', robots: { index: false } };

export default function TrackOrderPage() {
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-bold">Track your order</h1>
      <TrackForm />
    </div>
  );
}
