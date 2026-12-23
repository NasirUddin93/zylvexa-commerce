'use client';

import { type PermissionKey } from '@zylvexa/contracts';
import { Button, EmptyState } from '@zylvexa/ui';
import { type ComponentType, useState } from 'react';
import { useCan } from '@/hooks/use-me';

export interface Tab {
  key: string;
  label: string;
  Content: ComponentType;
  /** Hides the tab from people without it. */
  permission?: PermissionKey;
}

/** Shows the tabs the user may open, starting with the first one. */
export function Tabs({ tabs }: { tabs: Tab[] }) {
  const can = useCan();
  const [active, setActive] = useState<string>();
  const visible = tabs.filter((t) => !t.permission || can(t.permission));
  const current = visible.find((t) => t.key === active) ?? visible[0];
  if (!current) return <EmptyState title="You do not have access to this page" />;

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2 print:hidden" role="tablist">
        {visible.map((t) => (
          <Button
            key={t.key}
            role="tab"
            aria-selected={current.key === t.key}
            size="sm"
            variant={current.key === t.key ? 'default' : 'outline'}
            onClick={() => setActive(t.key)}
          >
            {t.label}
          </Button>
        ))}
      </div>
      <current.Content />
    </>
  );
}
