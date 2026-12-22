/** Plain, dependency-free email templates. User-controlled values are escaped in HTML. */
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

function layout(title: string, body: string, link?: { href: string; label: string }) {
  const button = link
    ? `<p><a href="${esc(link.href)}" style="background:#0f172a;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${esc(link.label)}</a></p><p style="color:#64748b;font-size:12px">Or open: ${esc(link.href)}</p>`
    : '';
  return `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:auto"><h2>${esc(title)}</h2><p>${esc(body)}</p>${button}<p style="color:#94a3b8;font-size:12px">Zylvexa Commerce</p></div>`;
}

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
  invitation: (tenantName: string, link: string) => ({
    subject: `You're invited to join ${tenantName} on Zylvexa`,
    text: `You have been invited to join ${tenantName}.\n\nAccept the invitation: ${link}\n\nThis invitation expires in 7 days.`,
    html: layout(
      `Join ${tenantName}`,
      'You have been invited to join this business on Zylvexa Commerce. The invitation expires in 7 days.',
      { href: link, label: 'Accept invitation' },
    ),
  }),
  lowStock: (sku: string, warehouse: string, available: number, threshold: number) => ({
    subject: `Low stock: ${sku} in ${warehouse}`,
    text: `${sku} has ${available} unit(s) available in ${warehouse} (threshold ${threshold}).`,
    html: layout(
      `Low stock: ${sku}`,
      `${sku} has ${available} unit(s) available in ${warehouse} (threshold ${threshold}).`,
    ),
  }),
};
