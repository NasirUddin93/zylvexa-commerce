'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  PERMISSIONS,
  type PosProductDto,
  type PosSaleDto,
  type PosSessionDto,
} from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import {
  Button,
  buttonVariants,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  LoadingState,
} from '@zylvexa/ui';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useCan } from '@/hooks/use-me';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, ApiClientError, errorMessage } from '@/lib/api-client';
import { CartPanel } from './cart-panel';
import { MAX_LINES, priceCart, type SaleBody, useCart } from './cart-store';
import { PaymentPanel } from './payment-panel';
import { ProductPicker } from './product-picker';
import { Receipt } from './receipt';
import { refreshPos } from './shared';

/** The sale may have been saved even though the till got no usable answer. */
const isUnanswered = (err: unknown) =>
  err instanceof ApiClientError &&
  (err.status === 0 || err.status >= 500 || err.code === 'IDEMPOTENCY_IN_PROGRESS');

/** Current prices and stock of the given variants (the API takes at most 100 at a time). */
async function fetchLatest(warehouseId: string, ids: string[]): Promise<PosProductDto[]> {
  const pages: Promise<{ items: PosProductDto[] }>[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const variantIds = ids.slice(i, i + 100).join(',');
    pages.push(api.list('/pos/products', { warehouseId, variantIds, pageSize: 100 }));
  }
  return (await Promise.all(pages)).flatMap((p) => p.items);
}

export function SellScreen({ session }: { session: PosSessionDto }) {
  const { id: sessionId, warehouseId, currency } = session;
  const canDiscount = useCan()(PERMISSIONS.POS_DISCOUNT);
  const queryClient = useQueryClient();
  const searchRef = useRef<HTMLInputElement>(null);
  const [paying, setPaying] = useState(false);
  const [sold, setSold] = useState<PosSaleDto | null>(null);
  const cart = useCart();
  const { start, sync } = cart;

  const refreshCart = useCallback(async () => {
    const ids = useCart.getState().lines.map((l) => l.variantId);
    if (ids.length) sync(await fetchLatest(warehouseId, ids));
  }, [sync, warehouseId]);

  useEffect(() => {
    start(sessionId);
    // Prices may have changed since a saved cart was left. The server checks them again anyway.
    refreshCart().catch(() => undefined);
  }, [start, sessionId, refreshCart]);

  const sale = useMutation({
    // Fail at once when offline instead of waiting silently for the connection.
    networkMode: 'always',
    mutationFn: (next: SaleBody) => {
      const { key, body } = cart.begin(next);
      return api.post<PosSaleDto>(`/pos/sessions/${sessionId}/sales`, body, {
        idempotencyKey: key,
      });
    },
    onSuccess: (saved) => {
      setPaying(false);
      setSold(saved);
      cart.clear();
      return refreshPos(queryClient);
    },
    onError: async (err) => {
      setPaying(false);
      if (isUnanswered(err)) return;
      // Refused, so nothing was saved: show the cart again with what is true now.
      cart.dropAttempt();
      await refreshCart().catch(() => undefined);
      await refreshPos(queryClient);
    },
  });
  const send = useSingleFlight(sale.mutateAsync);

  // Ready for the next scan whenever the cart is shown.
  useEffect(() => {
    if (!paying) searchRef.current?.focus();
  }, [paying]);

  if (cart.sessionId !== sessionId) return <LoadingState />;
  if (sold) return <SaleDone sale={sold} onNext={() => setSold(null)} />;

  const priced = priceCart(cart.lines, currency, canDiscount);
  const focusSearch = () => searchRef.current?.focus();
  const pick = (product: PosProductDto) => {
    focusSearch();
    const known = cart.lines.some((l) => l.variantId === product.variantId);
    if (!known && cart.lines.length >= MAX_LINES) {
      return `A sale can have at most ${MAX_LINES} different products`;
    }
    if (product.currency !== currency) return `This product is priced in ${product.currency}`;
    cart.add(product);
  };
  const pay = (input: Pick<SaleBody, 'payments' | 'note'>) =>
    send({
      ...input,
      expectedTotal: priced.totals.total,
      items: priced.lines.map(({ line }) => ({
        variantId: line.variantId,
        quantity: line.quantity,
        discount: (canDiscount && line.discount.trim()) || undefined,
      })),
    });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
        <p>
          <strong className="text-slate-900">{session.terminalName}</strong> ·{' '}
          {session.warehouseName} · session {session.number}
        </p>
        <Link
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
          href={`/pos/sessions/${sessionId}`}
        >
          Cash in/out and close register
        </Link>
      </div>
      {cart.attempt && !paying ? (
        <UnansweredSale
          busy={sale.isPending}
          total={formatMoney(cart.attempt.body.expectedTotal, currency)}
          error={sale.error}
          onRetry={() => cart.attempt && send(cart.attempt.body)}
          onDiscard={() => {
            cart.dropAttempt();
            sale.reset();
          }}
        />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          {/* Products cannot be added while paying: the total on screen must stay what is paid. */}
          <div inert={paying} className={paying ? 'opacity-40' : undefined}>
            <ProductPicker session={session} inputRef={searchRef} onPick={pick} />
          </div>
          <div className="space-y-4 lg:sticky lg:top-6">
            {sale.error ? <ErrorState message={errorMessage(sale.error)} /> : null}
            {paying ? (
              <PaymentPanel
                total={priced.totals.total}
                currency={currency}
                busy={sale.isPending}
                onPay={pay}
                onBack={() => setPaying(false)}
              />
            ) : (
              <CartPanel
                cart={priced}
                currency={currency}
                canDiscount={canDiscount}
                onEdited={focusSearch}
                onPay={() => {
                  sale.reset();
                  setPaying(true);
                }}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}

function UnansweredSale({
  busy,
  total,
  error,
  onRetry,
  onDiscard,
}: {
  busy: boolean;
  total: string;
  error: Error | null;
  onRetry: () => void;
  onDiscard: () => void;
}) {
  return (
    <Card className="max-w-lg">
      <CardHeader>
        <CardTitle>The last sale of {total} is not confirmed</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm text-slate-600">
        {error ? <ErrorState message={errorMessage(error)} /> : null}
        <p>
          The till got no answer, so the sale may already be saved. Checking again is safe: it is
          never recorded twice.
        </p>
        <Button autoFocus disabled={busy} onClick={onRetry}>
          {busy ? 'Checking…' : 'Check and finish the sale'}
        </Button>
        <p className="border-t border-slate-100 pt-4">
          If it keeps failing, look for the sale in the Sales tab first. Going back to the cart and
          selling again could record it twice.
        </p>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onDiscard}>
          It is not in Sales, go back to the cart
        </Button>
      </CardContent>
    </Card>
  );
}

function SaleDone({ sale, onNext }: { sale: PosSaleDto; onNext: () => void }) {
  return (
    <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
      <Card className="print:hidden">
        <CardHeader>
          <CardTitle>Sale {sale.number} saved</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div>
            <p className="text-sm text-slate-500">Change to give</p>
            <p className="text-4xl font-semibold tabular-nums">
              {formatMoney(sale.changeDue, sale.currency)}
            </p>
          </div>
          <div className="flex gap-2">
            <Button autoFocus size="lg" onClick={onNext}>
              New sale
            </Button>
            <Button size="lg" variant="outline" onClick={() => window.print()}>
              Print receipt
            </Button>
          </div>
        </CardContent>
      </Card>
      <Receipt saleId={sale.id} />
    </div>
  );
}
