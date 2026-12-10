# Alfalak Supermarket

Responsive Alfalak storefront and Node.js/Express API for the Saudi market. The repository currently contains the storefront, product catalogue, account pages, admin/seller dashboard UI, and an evolving marketplace backend.

## Runtime

- Node.js 24+
- MySQL 8+ for persistent production data
- Express API serves the static storefront and API from the same origin
- Currency and checkout display are configured around SAR
- Arabic/English UI elements are present in the storefront

## Local development

1. Install Node.js 24 or later.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and configure a local database, or leave `NODE_ENV` unset to use the development JSON store.
4. Run `npm start`.
5. Open `http://localhost:3000`.

The JSON store is for local development only. Production startup now requires MySQL and explicit administrator credentials. Customer COD orders are checked against the server-side Alfalak catalogue and are saved as pending until the store confirms fulfilment.

## Production environment

Set these values in the hosting provider's secret/environment settings. Do not commit a real `.env` file.

| Variable | Purpose |
| --- | --- |
| `NODE_ENV=production` | Enables production security behavior |
| `PORT` | Port supplied by the hosting platform |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Persistent MySQL connection |
| `SESSION_SECRET` | Random secret, at least 32 characters, used to sign HttpOnly sessions |
| `ALFALAK_ADMIN_EMAIL` | First administrator email |
| `ALFALAK_ADMIN_PASSWORD` | First administrator password, at least 12 characters |
| `MOYASAR_MODE=test` | Keep payments in test mode until live integration is verified |
| `MOYASAR_WEBHOOK_SECRET` | Webhook signing secret supplied by Moyasar |
| `ALLOWED_ORIGINS` | Optional comma-separated external origins; omit for same-origin hosting |
| `TRUST_PROXY=true` | Only when the host is behind a trusted reverse proxy |

Create the database and grant the application user access before starting the service. The server creates its core tables at startup. Back up the database and test restoration before launch.

## Security work in this branch

- Public registration is restricted to customer accounts; administrator credentials are provisioned from environment secrets.
- Login uses signed, HttpOnly, SameSite cookies instead of a client-readable pseudo-token.
- Administrative endpoints and management actions have server-side role checks.
- API rate limits and standard security headers are enabled.
- Predictable demo credentials are no longer created at startup.
- The committed `marketplace.json` demo data file was removed because it contained password hashes and personal contact data.
- Unverified live card payments are refused; the payment endpoint remains a test-mode scaffold.

## Important launch checklist

This branch is a security and deployment-hardening pass, **not yet a verified production release**. Before accepting customer orders, complete and test the following:

1. Finish persistent MySQL support for every marketplace workflow. Some existing seller/application/dashboard paths still use the local JSON store and need to be migrated.
2. Complete seller invitation, approval, account activation, and seller-owned product permissions end-to-end.
3. Reconcile seller/product identifiers and validate inventory, pricing, order totals, stock reservation, refunds, commissions, and payouts server-side.
4. Integrate Moyasar checkout and signed webhook event processing end-to-end. Do not enable live mode until real provider credentials and successful test transactions are verified.
5. Add customer order ownership checks and end-to-end tests for customer, seller, and administrator roles.
6. Verify Arabic RTL layout, delivery zones/fees, VAT invoices and business compliance requirements for the actual operator.
7. Configure the hosting platform, domain, HTTPS, backups, monitoring, and production secrets.
8. Remove old demo credentials from Git history, not just the latest tree. Rotate any credentials that may have been used outside this repository.

## Payment status

Visa/Mada labels in the interface are not proof of a connected payment gateway. The current payment route is scaffolding only. Keep `MOYASAR_MODE=test` until the complete checkout and webhook integration is implemented and verified.

## Repository workflow

Production changes are being prepared on the `alfalak-launch-completion` branch and tracked in [draft PR #3](https://github.com/visionx-innovation-pvt-Ltd/Alfalak-supermarket/pull/3). The existing `main` branch is not overwritten by this work.


## Current completion branch notes

- New public registrations are customer-only and receive a server-side HttpOnly session cookie.
- Seller applications require an authenticated customer account. Admin approval creates/links the seller profile and upgrades that account to the seller role.
- Seller product create/delete operations enforce seller ownership; unapproved seller products are hidden from the public products API.
- Seller profile/dashboard and customer order history/tracking have MySQL-backed paths.
- COD checkout accepts Alfalak catalogue items and published marketplace seller items. Seller stock is reserved transactionally and seller commission entries are recorded.
- Third-party seller products must be submitted with their seller ID in the cart item payload. The storefront integration for marketplace discovery/cart is still being completed.

Do not merge or deploy this branch until automated tests, MySQL integration checks, hybrid storefront/cart integration, delivery/tax policy decisions, hosting setup, and live smoke tests are complete.
