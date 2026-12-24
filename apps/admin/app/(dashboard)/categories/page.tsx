'use client';

import { PageHeader } from '@/components/page-header';
import { type Tab, Tabs } from '@/components/tabs';
import { Brands, Categories } from '@/features/categories/taxonomy';

const TABS: Tab[] = [
  { key: 'categories', label: 'Categories', Content: Categories },
  { key: 'brands', label: 'Brands', Content: Brands },
];

export default function CategoriesPage() {
  return (
    <>
      <PageHeader title="Categories & brands" description="Group the products in your catalog" />
      <Tabs tabs={TABS} />
    </>
  );
}
