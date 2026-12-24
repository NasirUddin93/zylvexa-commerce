import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

/**
 * A stand-in for Steadfast Courier, which has no test system. For tests and for trying shipments
 * without sending a real parcel.
 *
 *   pnpm --filter @zylvexa/api dev:fake-courier
 *   STEADFAST_API_URL=http://localhost:4600 (in .env), API key "testkey", secret key "testsecret"
 *
 * Open http://localhost:4600 to say what happens to a parcel.
 */
export const FAKE_KEYS = { apiKey: 'testkey', secretKey: 'testsecret' };

const STATUSES = ['in_review', 'pending', 'delivered', 'partial_delivered', 'cancelled'];

interface Parcel {
  id: number;
  code: string;
  status: string;
  fields: Record<string, unknown>;
}

const escape = (value: unknown) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export class FakeSteadfast {
  readonly parcels = new Map<string, Parcel>();
  /** Closes every connection without an answer. */
  down = false;
  /** What happens to a booking. `lost`: accepted, but the answer never arrives. */
  mode: 'accept' | 'refuse' | 'lost' = 'accept';

  private readonly server = createServer((req, res) => void this.handle(req, res));

  async listen(port: number): Promise<void> {
    await new Promise<void>((resolve) => this.server.listen(port, '127.0.0.1', resolve));
  }

  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  set(reference: string, status: string): void {
    this.parcels.get(reference)!.status = status;
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (this.down) return void res.destroy();
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    let body = '';
    for await (const chunk of req) body += String(chunk);
    if (pathname === '/') return this.page(req, body, res);

    const send = (status: number, answer: object) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(answer));
    };
    if (
      req.headers['api-key'] !== FAKE_KEYS.apiKey ||
      req.headers['secret-key'] !== FAKE_KEYS.secretKey
    ) {
      return send(401, { status: 401, message: 'Unauthorized Access (invalid API credentials)' });
    }
    if (pathname === '/get_balance') return send(200, { status: 200, current_balance: 0 });
    if (pathname === '/create_order') {
      const fields = JSON.parse(body) as Record<string, unknown>;
      const invoice = String(fields.invoice);
      if (this.mode === 'refuse' || this.parcels.has(invoice)) {
        return send(400, { status: 400, errors: { recipient_phone: ['The number is blocked.'] } });
      }
      const id = 1000 + this.parcels.size;
      const parcel = { id, code: `TRACK${id}`, status: 'in_review', fields };
      this.parcels.set(invoice, parcel);
      if (this.mode === 'lost') return void res.destroy();
      return send(200, {
        status: 200,
        message: 'Consignment has been created successfully.',
        consignment: { consignment_id: id, invoice, tracking_code: parcel.code },
      });
    }
    const parcel = this.parcels.get(decodeURIComponent(pathname.split('/').pop()!));
    if (!parcel) return send(404, { message: 'Not found' });
    send(200, { status: 200, delivery_status: parcel.status });
  }

  private page(req: IncomingMessage, body: string, res: ServerResponse): void {
    if (req.method === 'POST') {
      const form = new URLSearchParams(body);
      const parcel = this.parcels.get(form.get('invoice') ?? '');
      if (parcel) parcel.status = form.get('status') ?? parcel.status;
      res.writeHead(303, { location: '/' }).end();
      return;
    }
    const rows = [...this.parcels].map(
      ([invoice, p]) => `<h2>${escape(invoice)}: ${escape(p.status)}</h2>
<p>${escape(p.fields.recipient_name)}, ${escape(p.fields.recipient_address)}. Collect ${escape(p.fields.cod_amount)} BDT.</p>
<form method="post"><input type="hidden" name="invoice" value="${escape(invoice)}">
${STATUSES.map((s) => `<button name="status" value="${s}">${s}</button>`).join(' ')}</form>`,
    );
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><title>Fake courier</title><h1>Fake courier</h1>
<p>No real parcel is sent.</p>${rows.join('') || '<p>No parcels yet.</p>'}`);
  }
}

if (require.main === module) {
  const port = Number(process.env.FAKE_COURIER_PORT ?? 4600);
  void new FakeSteadfast()
    .listen(port)
    .then(() => process.stdout.write(`Fake courier: http://localhost:${port}\n`));
}
