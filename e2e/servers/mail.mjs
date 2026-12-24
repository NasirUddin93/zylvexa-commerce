/**
 * Takes the emails that the worker sends, so that none reach the development mailbox.
 * GET /?to=someone@example.com answers with the texts of the emails to that address.
 */
import { createServer as createHttpServer } from 'node:http';
import { createServer as createSmtpServer } from 'node:net';
import { PORTS } from '../env.mjs';

const emails = [];

/** Undoes the "quoted-printable" encoding, which breaks long lines such as links. */
const decode = (text) =>
  text
    .replace(/=\r\n/g, '')
    .replace(/(=[0-9A-F]{2})+/g, (codes) =>
      Buffer.from(codes.replaceAll('=', ''), 'hex').toString('utf8'),
    );

createSmtpServer((socket) => {
  let received = '';
  let to = [];
  let inMessage = false;
  socket.setEncoding('utf8');
  socket.on('error', () => socket.destroy());
  socket.on('data', (chunk) => {
    received += chunk;
    for (;;) {
      const end = inMessage ? '\r\n.\r\n' : '\r\n';
      const at = received.indexOf(end);
      if (at < 0) return;
      const part = received.slice(0, at);
      received = received.slice(at + end.length);
      if (inMessage) {
        emails.push({ to, text: decode(part) });
        inMessage = false;
        to = [];
      } else if (/^RCPT TO:/i.test(part)) {
        to.push(part.replace(/^[^<]*<|>.*$/g, '').toLowerCase());
      } else if (/^DATA/i.test(part)) {
        inMessage = true;
        socket.write('354 Go on\r\n');
        continue;
      } else if (/^QUIT/i.test(part)) {
        socket.end('221 Bye\r\n');
        return;
      }
      socket.write('250 OK\r\n');
    }
  });
  socket.write('220 Test mailbox\r\n');
}).listen(PORTS.smtp, '127.0.0.1');

createHttpServer((req, res) => {
  const to = new URL(req.url ?? '/', 'http://localhost').searchParams.get('to')?.toLowerCase();
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(emails.filter((e) => e.to.includes(to)).map((e) => e.text)));
}).listen(PORTS.mailbox, '127.0.0.1');
