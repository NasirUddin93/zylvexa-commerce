import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

/**
 * A stand-in for the SSLCommerz sandbox, for tests and for trying online payments without an
 * account or an internet connection. It copies the parts of API v4 that the adapter uses. Money
 * and refunds exist only in its memory.
 *
 *   pnpm --filter @zylvexa/api dev:fake-payments
 *   SSLCOMMERZ_SANDBOX_URL=http://localhost:4599 (in .env), store "teststore", password "testpass"
 */
export const FAKE_STORE = { id: 'teststore', password: 'testpass' };

interface Session {
  fields: Record<string, string>;
  status: string;
  valId: string;
  bankTranId: string;
  paid: { amount: string; currency: string };
  risk: string;
}

const md5 = (value: string) => createHash('md5').update(value).digest('hex');

export class FakeSslcommerz {
  readonly sessions = new Map<string, Session>();
  readonly refunds = new Map<string, { status: string; amount: string; reference: string }>();
  /** Closes every connection without an answer. */
  down = false;
  /** What happens to a refund request. `lost`: accepted, but the answer never arrives. */
  refundMode: 'processing' | 'failed' | 'lost' = 'processing';
  /** The status of an accepted refund until a test changes it. */
  refundStatus = 'processing';

  private readonly server = createServer((req, res) => {
    this.handle(req, res).catch(() => res.destroy());
  });

  async listen(port: number): Promise<void> {
    await new Promise<void>((resolve) => this.server.listen(port, '127.0.0.1', resolve));
  }

  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  /** The shopper pays. The options simulate a provider that reports something else. */
  pay(reference: string, { amount, risk = '0' }: { amount?: string; risk?: string } = {}): void {
    const session = this.session(reference);
    session.status = 'VALID';
    session.risk = risk;
    session.paid = {
      amount: amount ?? session.fields.total_amount,
      currency: session.fields.currency,
    };
  }

  fail(reference: string, status = 'FAILED'): void {
    this.session(reference).status = status;
  }

  /** The signed message that SSLCommerz posts to `ipn_url`. */
  callback(reference: string, password = FAKE_STORE.password): Record<string, string> {
    const s = this.session(reference);
    const fields: Record<string, string> = {
      tran_id: reference,
      status: s.status,
      val_id: s.valId,
      bank_tran_id: s.bankTranId,
      amount: s.paid.amount,
      currency: s.paid.currency,
      card_type: 'BKASH-BKash',
      card_no: '01700XXXX00',
      store_id: s.fields.store_id,
    };
    const signed: Record<string, string> = { ...fields, store_passwd: md5(password) };
    const message = Object.keys(signed)
      .sort()
      .map((name) => `${name}=${signed[name]}`)
      .join('&');
    return { ...fields, verify_key: Object.keys(fields).join(','), verify_sign: md5(message) };
  }

  private session(reference: string): Session {
    const session = this.sessions.get(reference);
    if (!session) throw new Error(`No payment ${reference}`);
    return session;
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (this.down) return void res.destroy();
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    let body = '';
    for await (const chunk of req) body += String(chunk);
    const params = Object.fromEntries(
      req.method === 'POST' ? new URLSearchParams(body) : url.searchParams,
    );
    if (url.pathname === '/pay') return this.page(url, req, params, res);

    const known = params.store_id === FAKE_STORE.id && params.store_passwd === FAKE_STORE.password;
    let answer: object | null;
    if (url.pathname === '/gwprocess/v4/api.php') {
      answer = known
        ? this.open(params, url.origin)
        : { status: 'FAILED', failedreason: 'Store Credential Error Or Store is De-active' };
    } else if (!known) answer = { APIConnect: 'FAILED', no_of_trans_found: 0, element: [] };
    else if (url.pathname.endsWith('/validationserverAPI.php'))
      answer = this.validate(params.val_id);
    else answer = this.query(params);
    if (!answer) return void res.destroy();
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(answer));
  }

  private open(fields: Record<string, string>, origin: string) {
    if (this.sessions.has(fields.tran_id)) return { status: 'FAILED', failedreason: 'Duplicate' };
    this.sessions.set(fields.tran_id, {
      fields,
      status: 'PENDING',
      valId: randomUUID(),
      bankTranId: randomUUID(),
      paid: { amount: fields.total_amount, currency: fields.currency },
      risk: '0',
    });
    return { status: 'SUCCESS', GatewayPageURL: `${origin}/pay?ref=${fields.tran_id}` };
  }

  private validate(valId: string) {
    const s = [...this.sessions.values()].find((x) => x.valId === valId);
    if (!s) return { APIConnect: 'DONE', status: 'INVALID_TRANSACTION' };
    return {
      APIConnect: 'DONE',
      status: s.status,
      tran_id: s.fields.tran_id,
      bank_tran_id: s.bankTranId,
      currency_amount: s.paid.amount,
      currency_type: s.paid.currency,
      card_type: 'BKASH-BKash',
      risk_level: s.risk,
    };
  }

  private query(p: Record<string, string>) {
    if (p.refund_ref_id) {
      const refund = this.refunds.get(p.refund_ref_id);
      return { APIConnect: 'DONE', status: refund?.status ?? 'cancelled' };
    }
    if (p.bank_tran_id) {
      if (this.refundMode === 'failed') {
        return { APIConnect: 'DONE', status: 'failed', errorReason: 'Balance too low' };
      }
      const id = randomUUID();
      this.refunds.set(id, {
        status: this.refundStatus,
        amount: p.refund_amount,
        reference: p.refe_id,
      });
      if (this.refundMode === 'lost') return null;
      return { APIConnect: 'DONE', status: 'success', refund_ref_id: id };
    }
    const s = this.sessions.get(p.tran_id);
    const element = s ? [{ tran_id: p.tran_id, val_id: s.valId, status: s.status }] : [];
    return { APIConnect: 'DONE', no_of_trans_found: element.length, element };
  }

  /** The payment page. Like the real one, it reports to the API and sends the browser back. */
  private async page(
    url: URL,
    req: IncomingMessage,
    params: Record<string, string>,
    res: ServerResponse,
  ): Promise<void> {
    const reference = url.searchParams.get('ref') ?? '';
    const { fields } = this.session(reference);
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (req.method !== 'POST') {
      res.end(`<!doctype html><title>Fake payment page</title><h1>Fake payment page</h1>
<p>Pay ${fields.total_amount} ${fields.currency}. No real money moves.</p>
<form method="post"><button name="do" value="pay">Pay</button>
<button name="do" value="fail">Let it fail</button></form>`);
      return;
    }
    if (params.do === 'pay') this.pay(reference);
    else this.fail(reference);
    const message = this.callback(reference);
    await fetch(fields.ipn_url, { method: 'POST', body: new URLSearchParams(message) }).catch(
      () => undefined,
    );
    const back = params.do === 'pay' ? fields.success_url : fields.fail_url;
    const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    // The real page also sends the browser back with a POST from another site.
    res.end(`<!doctype html><form method="post" action="${escape(back)}">
<input type="hidden" name="tran_id" value="${escape(reference)}"></form>
<script>document.forms[0].submit()</script>`);
  }
}

if (require.main === module) {
  const gateway = new FakeSslcommerz();
  // Nobody is there to finish refunds, so they are done when the worker asks for the first time.
  gateway.refundStatus = 'refunded';
  const port = Number(process.env.FAKE_PAYMENTS_PORT ?? 4599);
  void gateway.listen(port).then(() => {
    console.warn(`Fake SSLCommerz on http://localhost:${port}`);
  });
}
