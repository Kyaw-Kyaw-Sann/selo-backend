# Selo POS Backend

REST API for a single-store retail POS learning project, built with TypeScript, Express, and MySQL using raw parameterized SQL. Currency is MMK, with Owner and Cashier roles.

This project is still in development. Core workflows are implemented; final end-to-end verification is ongoing.

## Features

- Cookie authentication and staff management
- Products, product units, categories, and shared units
- Stock balances, movement history, and manual adjustments
- Suppliers and direct purchase receiving
- Cash or manually confirmed QR checkout, sale history, and receipts
- Customers, loyalty points, partial returns, and refunds
- Sales, product, payment, inventory, and cashier reports
- Role-based dashboard overview

## Requirements

- Node.js 22.12+ and npm
- MySQL 8.x and MySQL Workbench
- [Selo frontend](https://github.com/Kyaw-Kyaw-Sann/selo-frontend) for browser use; Bruno is optional for API testing

## Local setup

### 1. Install

```bash
git clone https://github.com/Kyaw-Kyaw-Sann/selo-backend.git
cd selo-backend
npm ci
```

Copy `.env.example` to `.env`. In PowerShell:

```powershell
Copy-Item .env.example .env
```

Set your MySQL credentials and `DB_NAME=selo`. Set `JWT_SECRET` to a random value of at least 32 characters. Keep `PORT=3000` and `FRONTEND_ORIGIN=http://localhost:5173` for the default local setup.

### 2. Create the database

In MySQL Workbench, run:

```sql
CREATE DATABASE selo CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

On this fresh database, execute every SQL file in [database/migrations](database/migrations) in filename order, from `001` through `011`. Stop if a script fails. There is no automatic migration runner; these scripts are not intended to be rerun on existing tables.

### 3. Add local demo accounts and catalog

From the backend folder, with `.env` configured:

```bash
node --import tsx database/seeds/002_sample_catalog.ts
```

Sign in with either demo account:

| Role | Username | Password |
| --- | --- | --- |
| Owner | demo.owner | SeloDemo123! |
| Cashier | demo.aung | SeloDemo123! |

These are public local-demo credentials. The seed stores bcrypt hashes and skips existing accounts; it does not reset their passwords. The older `001_initial_owner.sql` is not required for this demo setup.

Catalog stock starts at zero. Receive a purchase in the app, or optionally run `database/seeds/003_sample_transactions.sql` once in Workbench after the catalog seed. For that script, enable stop-on-error; if it fails, run `ROLLBACK;` without executing the final `COMMIT;`. Do not reimport it into the same database.

### 4. Run

```bash
npm run dev
```

- API: `http://localhost:3000/api`
- Health check: `http://localhost:3000/health`

Run the frontend in a separate terminal. The server checks its database connection before starting.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start development server with automatic restart |
| `npm run typecheck` | Check TypeScript without emitting files |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run the compiled server after building |

## API notes

Login uses `POST /api/auth/login` with JSON `{"username":"demo.owner","password":"SeloDemo123!"}`. Keep the returned HttpOnly cookie for authenticated requests. POST/PATCH requests, including login/logout, require `X-Selo-Request: 1` and JSON bodies use `Content-Type: application/json`.

Use `/api`, not `/api/v1`. Keep both apps on `localhost` for local cookie authentication. IDs and money values are returned as strings; timestamps and report dates use UTC. QR payments are confirmed manually, without a payment gateway.

## Project layout

- `src/modules/`: feature routes, validation, controllers, services, and repositories
- `src/config/` and `src/middlewares/`: configuration and shared request handling
- `database/`: manual SQL migrations and local seeds
- [selo.dbml](selo.dbml): database relationships

Keep local secrets in `.env` and out of Git.
