# Alfalak Supermarket

Responsive Saudi-market storefront and Node.js 24 / Express API. The project includes a storefront, product catalogue, account pages, and admin/seller dashboard interfaces.

## Agreed launch configuration

- **Business model:** Hybrid — Alfalak-owned catalogue plus third-party marketplace sellers.
- **Phase-one payment:** Cash on Delivery (COD) only. Online card payments remain disabled.
- **Hosting:** Google Cloud Run + Cloud SQL for MySQL, subject to confirming regional availability, database sizing and billing in the project.
- **Currency:** SAR.
- **Runtime:** Node.js 24+ and MySQL 8+.

## Local development

1. Install Node.js 24 or later.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and configure a local MySQL database, or leave `NODE_ENV` unset to use the development JSON store.
4. Run `npm start`.
5. Open `http://localhost:3000`.

The JSON store is for local development only. Production startup requires MySQL and explicit administrator credentials. The `/health` endpoint checks process liveness; `/ready` checks database readiness.

## Production deployment

The canonical container deployment is the included Dockerfile on Google Cloud Run, connected to Cloud SQL for MySQL. See [docs/PRODUCTION_RELEASE.md](docs/PRODUCTION_RELEASE.md) for the hosting decision, secrets, deployment outline, and release gates.

Configure secrets in Google Secret Manager / Cloud Run service configuration. Never commit a real `.env` file or expose passwords in source control.

Required production configuration:

| Variable | Purpose |
| --- | --- |
| `NODE_ENV=production` | Enables production security behavior |
| `PORT=8080` | Cloud Run service port |
| `INSTANCE_CONNECTION_NAME` | Cloud SQL instance connection name |
| `DB_SOCKET_PATH` | Optional Cloud SQL Unix socket path |
| `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Least-privilege MySQL application credentials |
| `SESSION_SECRET` | Random secret of at least 32 characters |
| `ALFALAK_ADMIN_EMAIL` | Initial administrator email |
| `ALFALAK_ADMIN_PASSWORD` | Unique password of at least 12 characters |
| `MOYASAR_MODE=test` | Keep card payments disabled / test-only |

## Security and release status

Security hardening already present includes customer-only public registration, signed HttpOnly SameSite sessions, administrator route guards, rate limiting, security headers, server-side product-price validation for the Alfalak catalogue, and COD-only order acceptance. Registration now establishes the session cookie, and the readiness endpoint checks MySQL availability.

**This repository is not yet approved for production customer traffic.** The agreed hybrid model is not fully implemented end-to-end. Current known blockers include:

1. Seller applications, approval, account activation, profile, and seller-owned product permissions are not consistently persisted and enforced through MySQL.
2. Hybrid checkout currently resolves products only from the Alfalak-owned `products.js` catalogue; seller catalogue items are not yet supported in checkout.
3. The admin order-tracking overview and some admin/seller views still use JSON-store paths; verify the newly added MySQL customer order-history, status and tracking paths with end-to-end tests.
4. Seller-specific sub-orders, commission ledger, payouts, COD settlement, refunds and fulfilment workflows need completion and tests.
5. Customer order ownership, role boundaries, CSRF/session behavior, stock reservation, delivery zones/fees, VAT invoices, returns policy, and privacy/terms need operator review and integration testing.
6. Git history still contains the deleted legacy `marketplace.json` blob. Rotate any credentials that may have been present; history cleanup requires a coordinated backup and contributor freeze.

Do not enable live Moyasar or advertise Visa/Mada checkout. COD remains the only phase-one payment method until the online payment lifecycle is implemented and independently verified.

## CI

The GitHub Actions workflow runs Node.js syntax checks, dependency vulnerability audit, and a Docker image build. These checks do not replace integration tests against a real disposable MySQL instance or a production deployment smoke test.
