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

| সমস্যা                                      | সমাধান                                                               |
| ------------------------------------------ | -------------------------------------------------------------------- |
| দোকানে "Add to cart" বা checkout বন্ধ       | `pnpm db:seed` চালান, তারপর এক মিনিট পর page refresh দিন             |
| "Store not found" দেখায়                    | `localhost:3200` নয়, `demo-shop.localhost:3200` খুলুন                  |
| "table does not exist" বা API-তে error 500 | `pnpm db:deploy` চালান                                               |
| Database-এ connect হয় না                   | Docker চালু আছে কিনা দেখুন, তারপর `pnpm infra:up`                      |
| "port already in use"                      | আগের `pnpm dev` অন্য terminal-এ চালু আছে, সেটা `Ctrl + C` দিয়ে বন্ধ করুন |
| Email আসে না                               | `pnpm dev:worker` চালু আছে কিনা দেখুন                                  |
