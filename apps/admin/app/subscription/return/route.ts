/**
 * The payment provider sends the owner back here, with a POST from its own site. What it posts is
 * ignored: anyone could send it, and the page asks the API what really happened.
 */
function toSubscription() {
  return new Response(null, { status: 303, headers: { location: '/subscription?returned=1' } });
}

export { toSubscription as GET, toSubscription as POST };
