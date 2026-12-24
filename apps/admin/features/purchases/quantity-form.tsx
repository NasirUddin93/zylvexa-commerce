'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type GoodsReceiptDto,
  type PurchaseOrderDto,
  SUPPLIER_RETURN_REASONS,
} from '@zylvexa/contracts';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
  Select,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import { type ReactNode, useRef, useState } from 'react';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage, newIdempotencyKey } from '@/lib/api-client';
import { humanize } from '@/lib/format';
import { refreshPurchases } from './shared';

interface QuantityLine {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  max: number;
}

/** Shared by everything that receives or returns: one quantity per line, limited to what is left. */
export function QuantityForm({
  title,
  description,
  maxLabel,
  lines,
  prefill,
  submitLabel,
  path,
  extra,
  children,
  onDone,
}: {
  title: string;
  description: string;
  maxLabel: string;
  lines: QuantityLine[];
  /** Start with every line at its maximum. */
  prefill: boolean;
  submitLabel: string;
  path: string;
  /** Sent along with the quantities. */
  extra?: Record<string, unknown>;
  children?: ReactNode;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const open = lines.filter((l) => l.max > 0);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(open.map((l) => [l.variantId, prefill ? String(l.max) : ''])),
  );
  // One key per form, so a double-click or retry cannot move the stock twice.
  const idempotencyKey = useRef(newIdempotencyKey());

  const items = open
    .map((l) => ({ variantId: l.variantId, quantity: Number(values[l.variantId] || 0) }))
    .filter((i) => i.quantity !== 0);
  const isValid = (l: QuantityLine) => {
    const n = Number(values[l.variantId] || 0);
    return Number.isInteger(n) && n >= 0 && n <= l.max;
  };
  const valid = items.length > 0 && open.every(isValid);

  const save = useMutation({
    mutationFn: (_: void) =>
      api.post(path, { ...extra, items }, { idempotencyKey: idempotencyKey.current }),
    onSuccess: async () => {
      await refreshPurchases(queryClient);
      onDone();
    },
  });

  const submit = useSingleFlight(save.mutateAsync);

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) submit();
          }}
        >
          {save.error ? <ErrorState message={errorMessage(save.error)} /> : null}
          <Table>
            <THead>
              <TR>
                <TH>Product</TH>
                <TH className="text-right">{maxLabel}</TH>
                <TH className="w-36">Quantity</TH>
              </TR>
            </THead>
            <TBody>
              {open.map((l) => (
                <TR key={l.variantId}>
                  <TD>
                    {l.productName} · {l.variantName}
                    <span className="block font-mono text-xs text-slate-500">{l.sku}</span>
                  </TD>
                  <TD className="text-right tabular-nums">{l.max}</TD>
                  <TD>
                    <Input
                      aria-label={`Quantity of ${l.productName} ${l.variantName}`}
                      type="number"
                      min={0}
                      max={l.max}
                      step={1}
                      aria-invalid={!isValid(l)}
                      value={values[l.variantId]}
                      onChange={(e) => setValues((v) => ({ ...v, [l.variantId]: e.target.value }))}
                    />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <div className="grid gap-4 md:grid-cols-2">{children}</div>
          <div className="flex gap-2">
            <Button type="submit" disabled={!valid || save.isPending}>
              {save.isPending ? 'Saving…' : submitLabel}
            </Button>
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function ReceiveGoodsForm({
  order,
  onDone,
}: {
  order: PurchaseOrderDto;
  onDone: () => void;
}) {
  const [supplierReference, setSupplierReference] = useState('');
  const [note, setNote] = useState('');
  return (
    <QuantityForm
      title="Receive goods"
      description={`Adds stock to ${order.warehouseName}. Set 0 for products that did not arrive.`}
      maxLabel="Still to receive"
      lines={order.items.map((i) => ({ ...i, max: i.quantity - i.receivedQuantity }))}
      prefill
      submitLabel="Receive into stock"
      path={`/purchase-orders/${order.id}/receipts`}
      extra={{ supplierReference: supplierReference || undefined, note: note || undefined }}
      onDone={onDone}
    >
      <Field label="Delivery note / invoice no." htmlFor="supplierReference">
        <Input
          id="supplierReference"
          maxLength={100}
          value={supplierReference}
          onChange={(e) => setSupplierReference(e.target.value)}
        />
      </Field>
      <Field label="Note" htmlFor="receiptNote">
        <Input
          id="receiptNote"
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
    </QuantityForm>
  );
}

export function ReturnGoodsForm({
  receipt,
  onDone,
}: {
  receipt: GoodsReceiptDto;
  onDone: () => void;
}) {
  const [reason, setReason] = useState<string>(SUPPLIER_RETURN_REASONS[0]);
  const [note, setNote] = useState('');
  return (
    <QuantityForm
      title={`Return goods from ${receipt.number}`}
      description={`Removes stock from ${receipt.warehouseName} and sends it back to ${receipt.supplierName}.`}
      maxLabel="Can be returned"
      lines={receipt.items.map((i) => ({ ...i, max: i.quantity - i.returnedQuantity }))}
      prefill={false}
      submitLabel="Return to supplier"
      path={`/goods-receipts/${receipt.id}/returns`}
      extra={{ reason, note: note || undefined }}
      onDone={onDone}
    >
      <Field label="Reason" htmlFor="returnReason">
        <Select id="returnReason" value={reason} onChange={(e) => setReason(e.target.value)}>
          {SUPPLIER_RETURN_REASONS.map((r) => (
            <option key={r} value={r}>
              {humanize(r)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Note" htmlFor="returnNote">
        <Input
          id="returnNote"
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
    </QuantityForm>
  );
}
