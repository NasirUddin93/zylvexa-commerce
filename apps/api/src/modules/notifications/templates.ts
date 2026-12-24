import {
  type OrderPaymentMethod,
  type OrderStatus,
  type ShipmentTrackingDto,
} from '@zylvexa/contracts';
import { type SubscriptionNotice } from '../subscriptions/subscription-notices.service';

/** Plain, dependency-free email templates. User-controlled values are escaped in HTML. */
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

function layout(
  title: string,
  body: string,
  link?: { href: string; label: string },
  list: string[] = [],
) {
  const button = link
    ? `<p><a href="${esc(link.href)}" style="background:#0f172a;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${esc(link.label)}</a></p><p style="color:#64748b;font-size:12px">Or open: ${esc(link.href)}</p>`
    : '';
  const items = list.length ? `<ul>${list.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '';
  return `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:auto"><h2>${esc(title)}</h2><p>${esc(body)}</p>${items}${button}<p style="color:#94a3b8;font-size:12px">Zylvexa Commerce</p></div>`;
}

interface SubscriptionMail {
  number: string;
  plan: string;
  total: string;
}

/** Steps a customer wants to hear about. Internal steps such as packing send no email. */
const ORDER_NEWS: Partial<Record<OrderStatus, { subject: string; body: string }>> = {
  CONFIRMED: { subject: 'confirmed', body: 'has been confirmed and is being prepared.' },
  SHIPPED: { subject: 'on its way', body: 'has been shipped and is on its way to you.' },
  DELIVERED: { subject: 'delivered', body: 'has been delivered. Thank you for shopping with us.' },
  CANCELLED: { subject: 'cancelled', body: 'has been cancelled.' },
  FAILED: { subject: 'not delivered', body: 'could not be delivered. Please contact the store.' },
};

export const templates = {
  verifyEmail: (name: string, link: string) => ({
    subject: 'Verify your Zylvexa email address',
    text: `Hi ${name},\n\nConfirm your email address: ${link}\n\nThis link expires in 48 hours.`,
    html: layout(`Hi ${name}`, 'Confirm your email address. This link expires in 48 hours.', {
      href: link,
      label: 'Verify email',
    }),
  }),
  resetPassword: (name: string, link: string) => ({
    subject: 'Reset your Zylvexa password',
    text: `Hi ${name},\n\nReset your password: ${link}\n\nThis link expires in 30 minutes. If you did not request it, ignore this email.`,
    html: layout(
      `Hi ${name}`,
      'Use the link below to reset your password. It expires in 30 minutes. If you did not request this, ignore this email.',
      { href: link, label: 'Reset password' },
    ),
  }),
  customerResetPassword: (store: string, name: string, link: string) => {
    const body = `Choose a new password for your account at ${store}. This link expires in 30 minutes. If you did not ask for it, ignore this email.`;
    return {
      subject: `${store}: choose a new password`,
      text: `Hi ${name},\n\n${body}\n\n${link}`,
      html: layout(`Hi ${name}`, body, { href: link, label: 'Choose a new password' }),
    };
  },
  invitation: (tenantName: string, link: string) => ({
    subject: `You're invited to join ${tenantName} on Zylvexa`,
    text: `You have been invited to join ${tenantName}.\n\nAccept the invitation: ${link}\n\nThis invitation expires in 7 days.`,
    html: layout(
      `Join ${tenantName}`,
      'You have been invited to join this business on Zylvexa Commerce. The invitation expires in 7 days.',
      { href: link, label: 'Accept invitation' },
    ),
  }),
  subscriptionPaid: (business: string, i: SubscriptionMail, until: string, link: string) => {
    const body = `We received ${i.total} for ${business}. The ${i.plan} plan is paid until ${until}. The invoice number is ${i.number}.`;
    return {
      subject: `${business}: subscription paid`,
      text: `${body}\n\n${link}`,
      html: layout('Thank you for your payment', body, { href: link, label: 'Open the invoice' }),
    };
  },
  subscriptionNotice: (
    business: string,
    notice: SubscriptionNotice,
    s: { isTrial: boolean; periodEnd: string; readOnlyFrom: string; invoice?: SubscriptionMail },
    link: string,
  ) => {
    const pay = s.invoice
      ? ` Pay invoice ${s.invoice.number} of ${s.invoice.total} for the ${s.invoice.plan} plan to go on.`
      : ' Choose a plan to go on.';
    const readOnly =
      'you can only view your data and your online store takes no orders. Nothing is deleted.';
    const news = {
      ENDING: s.isTrial
        ? {
            subject: 'the free trial ends soon',
            body: `The free trial of ${business} ends on ${s.periodEnd}. After that, ${readOnly}`,
          }
        : {
            subject: 'time to renew the subscription',
            body: `The subscription of ${business} is paid until ${s.periodEnd}.`,
          },
      PAST_DUE: {
        subject: 'the subscription payment is late',
        body: `The subscription of ${business} ended on ${s.periodEnd}. Everything still works until ${s.readOnlyFrom}. After that, ${readOnly}`,
      },
      ENDED: {
        subject: 'the subscription has ended',
        body: `The subscription of ${business} has ended. From now on, ${readOnly}`,
      },
    }[notice];
    const body = news.body + pay;
    return {
      subject: `${business}: ${news.subject}`,
      text: `${body}\n\n${link}`,
      html: layout(`Subscription of ${business}`, body, { href: link, label: 'Open Subscription' }),
    };
  },
  lowStock: (sku: string, warehouse: string, available: number, threshold: number) => ({
    subject: `Low stock: ${sku} in ${warehouse}`,
    text: `${sku} has ${available} unit(s) available in ${warehouse} (threshold ${threshold}).`,
    html: layout(
      `Low stock: ${sku}`,
      `${sku} has ${available} unit(s) available in ${warehouse} (threshold ${threshold}).`,
    ),
  }),
  orderPlaced: (
    store: string,
    number: string,
    total: string,
    items: string[],
    method: OrderPaymentMethod,
  ) => {
    const how =
      method === 'ONLINE'
        ? 'to be paid online. The store prepares it once you have paid'
        : 'to be paid in cash on delivery';
    const body = `${store} received your order ${number}. The total is ${total}, ${how}.`;
    return {
      subject: `${store}: order ${number} received`,
      text: `${body}\n\n${items.map((i) => `- ${i}`).join('\n')}`,
      html: layout('Thank you for your order', body, undefined, items),
    };
  },
  orderRefunded: (store: string, number: string, amount: string) => {
    const body = `${store} refunded ${amount} for your order ${number}. It can take some days until your bank or wallet shows it.`;
    return {
      subject: `${store}: refund for order ${number}`,
      text: body,
      html: layout(`Refund for order ${number}`, body),
    };
  },
  returnDecided: (store: string, order: string, approved: boolean, reply: string | null) => {
    const body = approved
      ? `${store} accepts your return for order ${order}. Send the products back as agreed with the store.`
      : `${store} cannot accept your return for order ${order}.`;
    const list = reply ? [`Message from the store: ${reply}`] : [];
    return {
      subject: `${store}: your return for order ${order}`,
      text: [body, ...list].join('\n\n'),
      html: layout(approved ? 'Return accepted' : 'Return not accepted', body, undefined, list),
    };
  },
  /** Null when the customer is not told about this status. */
  orderStatus: (
    store: string,
    number: string,
    status: OrderStatus,
    parcel?: ShipmentTrackingDto,
  ) => {
    const news = ORDER_NEWS[status];
    if (!news) return null;
    const link = parcel?.trackingUrl
      ? { href: parcel.trackingUrl, label: 'Follow your parcel' }
      : undefined;
    const by = parcel
      ? ` It is delivered by ${parcel.courierName}${
          parcel.trackingNumber ? `, tracking number ${parcel.trackingNumber}` : ''
        }.`
      : '';
    const body = `Your order ${number} from ${store} ${news.body}${by}`;
    return {
      subject: `${store}: order ${number} ${news.subject}`,
      text: link ? `${body}\n\n${link.label}: ${link.href}` : body,
      html: layout(`Order ${number}`, body, link),
    };
  },
};
