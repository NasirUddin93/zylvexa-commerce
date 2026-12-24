'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type OrderDto, PERMISSIONS, type ShipmentDto } from '@zylvexa/contracts';
import { compareDecimal, formatMoney } from '@zylvexa/shared-utils';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
  Select,
  TD,
  TR,
} from '@zylvexa/ui';
import { useState } from 'react';
import { useIdempotentPost } from '@/hooks/use-idempotent-post';
import { useCan } from '@/hooks/use-me';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { Notice, Section } from './section';
import { refreshOrders, ShipmentBadge } from './shared';

const isOver = (s: ShipmentDto) =>
  s.status === 'CANCELLED' ||
  s.status === 'REFUSED' ||
  s.status === 'DELIVERED' ||
  s.status === 'RETURNED';

/** Who carries the parcel of one order and how far it is. */
export function OrderShipments({ order }: { order: OrderDto }) {
  const canManage = useCan()(PERMISSIONS.ORDERS_MANAGE);
  const current = order.shipments.find((s) => !isOver(s));
  const canAdd =
    canManage && !current && (order.status === 'READY_TO_SHIP' || order.status === 'SHIPPED');
  return (
    <>
      {current?.needsCheck ? (
        <Notice>
          <strong>Look this parcel up at {current.courierName}.</strong>{' '}
          {current.status === 'BOOKING'
            ? `It is not clear whether the booking worked. Search for ${current.reference}. If the parcel is there, wait until it shows up here. If it is not, cancel the shipment and book again.`
            : current.status === 'PARTLY_DELIVERED'
              ? 'The customer took only a part of it. Mark the order as delivered, then record what comes back as a return.'
              : 'It has been on its way for more than two weeks.'}
        </Notice>
      ) : null}
      {canAdd ? <ShipmentForm order={order} /> : null}
      {order.shipments.length ? (
        <Section title="Shipment" head={['When', 'Courier', 'Tracking', '>To collect', 'Status']}>
          {order.shipments.map((s) => (
            <TR key={s.id}>
              <TD className="whitespace-nowrap">{formatDateTime(s.createdAt)}</TD>
              <TD className="break-words">{s.courierName}</TD>
              <TD className="break-all">
                {s.trackingUrl ? (
                  <a className="underline" href={s.trackingUrl} target="_blank" rel="noreferrer">
                    {s.trackingNumber ?? 'Follow parcel'}
                  </a>
                ) : (
                  (s.trackingNumber ?? '—')
                )}
                {s.courier === 'OTHER' ? null : (
                  <span className="block text-xs text-slate-500">{s.reference}</span>
                )}
              </TD>
              <TD className="whitespace-nowrap text-right tabular-nums">
                {compareDecimal(s.codAmount, '0') > 0
                  ? formatMoney(s.codAmount, order.currency)
                  : '—'}
              </TD>
              <TD>
                <ShipmentBadge s={s} />
                {s.note ? (
                  <span className="mt-1 block break-words text-xs text-slate-500">{s.note}</span>
                ) : null}
                {canManage && !isOver(s) ? <ShipmentActions order={order} shipment={s} /> : null}
              </TD>
            </TR>
          ))}
        </Section>
      ) : null}
    </>
  );
}

function ShipmentActions({ order, shipment }: { order: OrderDto; shipment: ShipmentDto }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const path = `/orders/${order.id}/shipments/${shipment.id}`;
  const onSettled = () => refreshOrders(queryClient);
  const check = useMutation({ mutationFn: () => api.post<OrderDto>(`${path}/check`), onSettled });
  const runCheck = useSingleFlight(check.mutateAsync);
  const cancel = useIdempotentPost<OrderDto>(`${path}/cancel`, { onSettled });
  const other = shipment.courier === 'OTHER';
  const error = cancel.error ?? check.error;

  return (
    <div className="mt-2 space-y-2 text-xs">
      {error ? <p className="text-red-700">{errorMessage(error)}</p> : null}
      {asking ? (
        <>
          <p className="max-w-xs">
            {other
              ? 'This removes the courier from the order, for example to correct a tracking number.'
              : `First cancel the parcel in your ${shipment.courierName} panel. This does not do it for you.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="destructive"
              disabled={cancel.isPending}
              onClick={() => cancel.submit({})}
            >
              {other ? 'Remove' : 'It is cancelled there'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
              Go back
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          {other ? null : (
            <Button
              size="sm"
              variant="outline"
              disabled={check.isPending}
              onClick={() => runCheck()}
            >
              {check.isPending ? 'Checking…' : check.isSuccess ? 'Up to date' : 'Check now'}
            </Button>
          )}
          {other || order.status === 'READY_TO_SHIP' ? (
            <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
              Cancel shipment
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function ShipmentForm({ order }: { order: OrderDto }) {
  const queryClient = useQueryClient();
  const couriers = useQuery({
    queryKey: ['couriers'],
    queryFn: () => api.get<{ steadfast: boolean }>('/shipments/couriers'),
  });
  // Steadfast collects a parcel, so it can only be booked before the parcel leaves.
  const canBook = !!couriers.data?.steadfast && order.status === 'READY_TO_SHIP';
  const [choice, setChoice] = useState<'STEADFAST' | 'OTHER' | null>(null);
  const courier = canBook ? (choice ?? 'STEADFAST') : 'OTHER';
  const [form, setForm] = useState({ courierName: '', trackingNumber: '', trackingUrl: '' });
  const post = useIdempotentPost<OrderDto>(`/orders/${order.id}/shipments`, {
    onSettled: () => refreshOrders(queryClient),
  });
  const collects = order.paymentMethod === 'CASH_ON_DELIVERY' && order.paymentStatus === 'UNPAID';

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Send with a courier</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="max-w-xl space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const typed = Object.entries(form)
              .map(([name, value]) => [name, value.trim()])
              .filter(([, value]) => value);
            post.submit({ courier, ...(courier === 'OTHER' ? Object.fromEntries(typed) : {}) });
          }}
        >
          {post.error ? <ErrorState message={errorMessage(post.error)} /> : null}
          {canBook ? (
            <Field label="Courier" htmlFor="courier">
              <Select
                id="courier"
                value={courier}
                onChange={(e) => setChoice(e.target.value as 'STEADFAST' | 'OTHER')}
              >
                <option value="STEADFAST">Steadfast</option>
                <option value="OTHER">Another courier or own rider</option>
              </Select>
            </Field>
          ) : null}
          {courier === 'OTHER' ? (
            <>
              <Field label="Name of the courier or rider" htmlFor="courierName">
                <Input
                  id="courierName"
                  required
                  maxLength={60}
                  value={form.courierName}
                  onChange={(e) => setForm({ ...form, courierName: e.target.value })}
                />
              </Field>
              <Field label="Tracking number (optional)" htmlFor="trackingNumber">
                <Input
                  id="trackingNumber"
                  maxLength={100}
                  value={form.trackingNumber}
                  onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })}
                />
              </Field>
              <Field label="Link to follow the parcel (optional)" htmlFor="trackingUrl">
                <Input
                  id="trackingUrl"
                  type="url"
                  pattern="https://.*"
                  title="A link that starts with https://"
                  maxLength={500}
                  placeholder="https://"
                  value={form.trackingUrl}
                  onChange={(e) => setForm({ ...form, trackingUrl: e.target.value })}
                />
              </Field>
              <p className="text-sm text-slate-500">
                The customer can see this. Nothing is booked for you.
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-500">
              Steadfast gets the name, phone number and address of the customer.{' '}
              {collects
                ? `It collects ${formatMoney(order.total, order.currency)}.`
                : 'It collects no money, because the order is paid.'}{' '}
              Mark the order as shipped when you hand the parcel over.
            </p>
          )}
          <Button type="submit" disabled={post.isPending}>
            {courier === 'OTHER' ? 'Save courier' : post.isPending ? 'Booking…' : 'Book parcel'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
