# App চালানোর নিয়ম

সব command এই project folder-এর ভেতর থেকে চালাতে হবে। আগে থেকে লাগবে: Node 20.11 বা নতুন, pnpm 10
আর Docker (চালু অবস্থায়)।

## ১. প্রথমবার

```bash
pnpm install
```

`.env` file না থাকলে তবেই এটা চালান:

```bash
cp .env.example .env
```

```bash
pnpm infra:up
```

```bash
pnpm --filter @zylvexa/api prisma:generate
```

```bash
pnpm db:deploy
```

```bash
pnpm db:seed
```

- `infra:up`: Postgres, Redis আর Mailpit চালু করে।
- `db:deploy`: database-এর table তৈরি বা update করে।
- `db:seed`: demo দোকান আর product বানায়। আগে থেকে থাকলে নতুন করে বানায় না, শুধু
  online order চালু না থাকলে চালু করে।

## ২. প্রতিদিন

```bash
pnpm infra:up
```

```bash
pnpm dev
```

`pnpm dev` দিলে API, admin panel আর দোকান একসাথে চালু হয়। Email পাঠাতে আরেকটা terminal-এ এটাও চালান:

```bash
pnpm dev:worker
```

## ৩. Browser-এ খুলুন

| কী                | ঠিকানা                          |
| ----------------- | ------------------------------- |
| দোকান (customer)  | http://demo-shop.localhost:3200 |
| Admin panel       | http://localhost:3100           |
| API documentation | http://localhost:4000/api/docs  |
| Email দেখার জায়গা | http://localhost:8025           |

Admin panel-এর demo login [README.md](README.md)-এর "Seeded login" লাইনে আছে।

দোকানে account খুলে cart থেকে order দেওয়া যায় (টাকা delivery-র সময়)।

### Online payment পরীক্ষা করা (আসল টাকা কাটে না)

SSLCommerz account ছাড়াই একটা নকল payment page দিয়ে পরীক্ষা করা যায়।

1. একটা key বানান:

   ```bash
   openssl rand -base64 32
   ```

2. `.env` file-এ এই দুইটা লাইন দিন, তারপর `pnpm dev` আর `pnpm dev:worker` বন্ধ করে আবার চালান:

   ```
   CREDENTIALS_ENCRYPTION_KEY=<ওপরের key>
   SSLCOMMERZ_SANDBOX_URL=http://localhost:4599
   ```

3. আরেকটা terminal-এ নকল payment page চালান:

   ```bash
   pnpm --filter @zylvexa/api dev:fake-payments
   ```

4. Admin panel-এ Settings → Online payments খুলুন। Store `teststore`, password `testpass` দিন, Mode
   "Test" রাখুন আর "Customers can pay online"-এ টিক দিয়ে save করুন।
5. দোকানে checkout-এ "Pay online" বেছে order দিন।

নিজের SSLCommerz sandbox account থাকলে `SSLCOMMERZ_SANDBOX_URL` লাইনটা লাগবে না, ৩ নম্বরও না।

### Courier পরীক্ষা করা (আসল parcel যায় না)

**সাবধান:** Steadfast-এর কোনো test mode নেই। ১ নম্বর ধাপ না করলে booking আসল Steadfast-এ চলে যাবে।

1. `.env` file-এ এই লাইনটা দিন (ওপরের `CREDENTIALS_ENCRYPTION_KEY`-ও লাগবে), তারপর `pnpm dev` আর
   `pnpm dev:worker` বন্ধ করে আবার চালান:

   ```
   STEADFAST_API_URL=http://localhost:4600
   ```

2. আরেকটা terminal-এ নকল courier চালান:

   ```bash
   pnpm --filter @zylvexa/api dev:fake-courier
   ```

3. Admin panel-এ Settings → Courier খুলুন। API key `testkey`, secret key `testsecret` দিন, "Book parcels
   at Steadfast"-এ টিক দিয়ে save করুন।
4. একটা order "Ready to ship" পর্যন্ত নিন, তারপর "Book parcel" চাপুন।
5. http://localhost:4600 খুলে parcel-এর অবস্থা বদলান (যেমন `delivered`), তারপর order-এ "Check now" চাপুন।

Customer নিজে return চাইতে পারবে কিনা, সেটা Settings → Online store-এ দিনের সংখ্যা দিয়ে ঠিক হয়। 0 মানে বন্ধ।

## ৪. নতুন code আনার পর

`git pull` বা merge করার পর এই তিনটা একবার চালিয়ে নিন, তারপর `pnpm dev`:

```bash
pnpm install
```

```bash
pnpm --filter @zylvexa/api prisma:generate
```

```bash
pnpm db:deploy
```

## ৫. বন্ধ করা

`pnpm dev` আর `pnpm dev:worker`-এর terminal-এ `Ctrl + C` চাপুন। তারপর Docker-এর অংশ বন্ধ করতে:

```bash
pnpm infra:down
```

এতে database-এর data মুছে যায় না।

## ৬. সমস্যা হলে

| সমস্যা                                      | সমাধান                                                                           |
| ------------------------------------------ | -------------------------------------------------------------------------------- |
| দোকানে "Add to cart" বা checkout বন্ধ       | `pnpm db:seed` চালান, তারপর এক মিনিট পর page refresh দিন                         |
| "Store not found" দেখায়                    | `localhost:3200` নয়, `demo-shop.localhost:3200` খুলুন                              |
| "table does not exist" বা API-তে error 500 | `pnpm db:deploy` চালান                                                           |
| Database-এ connect হয় না                   | Docker চালু আছে কিনা দেখুন, তারপর `pnpm infra:up`                                  |
| "port already in use"                      | আগের `pnpm dev` অন্য terminal-এ চালু আছে, সেটা `Ctrl + C` দিয়ে বন্ধ করুন             |
| "Pay online" দেখায় না                      | Settings → Online payments চালু আছে কিনা দেখুন, তারপর এক মিনিট পর page refresh দিন |
| Email আসে না                               | `pnpm dev:worker` চালু আছে কিনা দেখুন                                              |

---

Admin Pannel:
demo-owner@zylvexa.test
DemoOwner#2026
demo-shop
---------------------------------------------------
