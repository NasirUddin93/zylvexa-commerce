import type { NextRequest } from 'next/server';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The payment provider sends the shopper back here, with a POST from its own site. Browsers leave
 * out the session cookie then, so this only leads on to the order page. What the provider posts is
 * ignored: anyone could send it, and the order page asks the API what really happened.
 */
function toOrder(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('order') ?? '';
  const path = UUID.test(id) ? `/account/orders/${id}?returned=1` : '/account/orders';
  return new Response(null, { status: 303, headers: { location: path } });
}

export { toOrder as GET, toOrder as POST };
