# SpendWise Backend

Production-ready multi-user Personal Finance and Expense Management REST API built with Node.js, Express, TypeScript, and MongoDB (Mongoose).

## Features

- **Strict Multi-User Data Isolation:** Every database query, mutation, receipt download, analytics aggregation, and report export is scoped to `req.user.id` extracted from verified JWT middleware.
- **Authentication & Session Security:**
  - `bcrypt` password hashing (12 rounds)
  - Short-lived JWT access tokens + HTTP-only cookie refresh token rotation with token-family reuse detection
  - Double-submit CSRF protection + origin allowlist on cookie-authenticated auth routes
  - Email verification, forgot/reset password, password change, active session listing/revocation, and full account deletion
- **Exact Financial Arithmetic:** All monetary amounts are stored and calculated in integer paise (`amountPaise`) with zero floating-point drift.
- **Complete Modules (`/api/v1`):**
  - Auth (`/auth/*`), Users & Settings (`/users/*`)
  - Categories (`/categories`), Transactions & Receipts (`/transactions`), Income (`/income`)
  - Monthly & Category Budgets with deduplicated 75% / 90% / 100% alerts (`/budgets`)
  - Dashboard, Monthly, Yearly, Category & Comparison Analytics (`/analytics/*`)
  - Savings Goals (`/savings-goals`), Idempotent Recurring Payments & Cron Runner (`/recurring`)
  - Financial Reports & PDF/CSV Exports (`/reports/*`), Notifications (`/notifications`)

## Environment Setup

Copy `.env.example` to `.env` and configure:

```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/spendwise
JWT_ACCESS_SECRET=<32+ char random secret>
JWT_REFRESH_SECRET=<32+ char random secret>
FRONTEND_URL=http://localhost:5173
CORS_ORIGINS=http://localhost:5173
COOKIE_SECURE=false
COOKIE_SAME_SITE=lax
```

For cross-origin production deployment (Vercel frontend -> Render backend), set:
- `COOKIE_SECURE=true`
- `COOKIE_SAME_SITE=none`
- `FRONTEND_URL=https://your-vercel-app.vercel.app`
- `CORS_ORIGINS=https://your-vercel-app.vercel.app`

## Scripts

```bash
npm install
npm run dev        # Start development server with tsx watch
npm run typecheck  # TypeScript check
npm run build      # Compile to dist/
npm start          # Run production build
npm test           # Run Vitest + Supertest + mongodb-memory-server suite
```

## Render Deployment

- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Health Check Path:** `/health`
