import { Card, CardHeader, CardTitle, Table, TBody, TH, THead, TR } from '@zylvexa/ui';
import { type ReactNode } from 'react';

export function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="mb-6 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      {children}
    </p>
  );
}

/** A titled table; a heading that starts with ">" is right-aligned. */
export function Section({
  title,
  head,
  action,
  children,
}: {
  title: string;
  head: string[];
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="mb-6">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{title}</CardTitle>
          {action}
        </div>
      </CardHeader>
      <Table>
        <THead>
          <TR>
            {head.map((h) => (
              <TH key={h} className={h.startsWith('>') ? 'text-right' : undefined}>
                {h.replace('>', '')}
              </TH>
            ))}
          </TR>
        </THead>
        <TBody>{children}</TBody>
      </Table>
    </Card>
  );
}
