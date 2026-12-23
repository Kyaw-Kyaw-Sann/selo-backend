# Selo POS — Backend API

REST API for **Selo**, a single-store retail POS and inventory management system built with TypeScript, Express, and MySQL/MariaDB using raw parameterized SQL (no ORM). Currency is **MMK**, with **Owner** and **Cashier** roles.

- **Case study:** [kyawkyawhsan.vercel.app/projects/selo](https://kyawkyawhsan.vercel.app/projects/selo)
- **Frontend repo:** [Kyaw-Kyaw-Sann/selo-frontend](https://github.com/Kyaw-Kyaw-Sann/selo-frontend)

## Core Features

- **Auth & RBAC:** HttpOnly JWT cookie authentication, bcrypt password hashing, CSRF header protection (`X-Selo-Request: 1`), and Owner/Cashier permissions
- **Catalog & Multi-Unit Products:** 2-level categories, shared units, up to 3 product-specific selling/purchasing units with integer base-unit conversions and barcodes
- **Inventory & Purchasing:** Direct purchase receiving, latest base-unit reference cost, signed stock adjustments, and immutable movement ledger (no negative stock)
- **Sales, Loyalty & Returns:** Server-side price/stock validation, Cash or manually confirmed QR checkout, loyalty earn/redeem ledger, and cumulative partial/full returns with selective restocking and owner-approved unrecovered points
- **Reports & Dashboard:** Role-based daily overview plus Sales, Product, Payment, Inventory, and Cashier reports

## Engineering Highlights

- **16-table normalized schema** ([selo.dbml](selo.dbml)) with raw parameterized SQL (`mysql2/promise`)
- **MySQL 8.x & MariaDB 10.11+ compatible** (`LOCK IN SHARE MODE` / `FOR UPDATE` row locking)
- **Atomic transactions & idempotency keys** across purchases, sales, loyalty, and returns
- **Immutable historical snapshots** for product names, units, prices, and reference costs

## Local Setup

### Requirements

- Node.js 20+ and npm
- MySQL 8.x or MariaDB 10.11+

### 1. Clone & install

```bash
git clone https://github.com/Kyaw-Kyaw-Sann/selo-backend.git
cd selo-backend
npm ci
```

Copy `.env.example` to `.env` (`Copy-Item .env.example .env` in PowerShell) and fill in your database credentials and a random `JWT_SECRET` (at least 32 characters):

```dotenv
NODE_ENV=development
PORT=3000
FRONTEND_ORIGIN=http://localhost:5173
API_BASE_PATH=

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=selo

JWT_SECRET=replace_with_at_least_32_random_characters
```

> Set `API_BASE_PATH=/pos` only when deploying under a subpath (for example `https://example.com/pos`). Leave it empty for local development.

### 2. Create database & run migrations

```sql
CREATE DATABASE selo CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Run the SQL files in [database/migrations](database/migrations) in order (`001` through `011`) on the fresh database.

### 3. Seed demo data

Build once, then run the showcase seed to populate realistic products, suppliers, customers, 7-day sales, purchases, and returns:

```bash
npm run build
node database/seeds/005_portfolio_showcase.mjs
```

Demo accounts (password: `SeloDemo123!`):

| Role | Username | Password |
| --- | --- | --- |
| Owner | `owner` | `SeloDemo123!` |
| Cashier | `aungmin` | `SeloDemo123!` |

### 4. Start the server

```bash
npm run dev
```

- API base URL: `http://localhost:3000/api`
- Health check: `http://localhost:3000/health`

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start dev server with `tsx watch` |
| `npm run typecheck` | Type-check without emitting files |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled production build |

## Project Structure

- `src/modules/` — feature routes, Zod schemas, controllers, services, and SQL repositories
- `src/config/` & `src/middlewares/` — environment validation, DB pool, auth, RBAC, CSRF, and error handling
- `database/migrations/` & `database/seeds/` — SQL schema migrations and demo seed scripts
- [selo.dbml](selo.dbml) — canonical 16-table ERD
