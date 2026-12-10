# Alfalak Supermarket — production release plan

## Hosting decision

Use **Google Cloud Run + Cloud SQL for MySQL**, deployed in the same Google Cloud region where available (prefer Dammam, Saudi Arabia, for the database and service). This fits the existing Node.js 24 / Express application and MySQL dependency, avoids managing a VM, and supports scale-to-zero for the web service. The database is a separate paid managed resource; estimate its cost before provisioning.

The repository's `app.yaml` is a legacy App Engine descriptor. The canonical deployment path for this release is the included Dockerfile on Cloud Run. Do not deploy both paths as competing production services.

## Runtime configuration

Build with the included Dockerfile. Configure the Cloud Run service to attach the Cloud SQL instance and provide these environment variables through Secret Manager / service configuration:

- `NODE_ENV=production`
- `PORT=8080`
- `INSTANCE_CONNECTION_NAME=PROJECT:REGION:INSTANCE`
- `DB_SOCKET_PATH=/cloudsql/PROJECT:REGION:INSTANCE` (optional; derived from INSTANCE_CONNECTION_NAME if omitted)
- `DB_USER`, `DB_PASSWORD`, `DB_NAME`
- `SESSION_SECRET` (random, at least 32 characters)
- `ALFALAK_ADMIN_EMAIL`
- `ALFALAK_ADMIN_PASSWORD` (at least 12 characters)
- `MOYASAR_MODE=test`

Never commit real credentials or paste secrets into chat. Grant the Cloud Run service identity only the Cloud SQL Client role and required Secret Manager access. Use a dedicated least-privilege MySQL user, not the database root account.

## Deployment outline

1. Create a Google Cloud project and enable billing.
2. Provision Cloud SQL for MySQL and a database/user; enable automated backups and point-in-time recovery.
3. Create secrets in Secret Manager for database password, session secret, and initial admin password.
4. Build and deploy this repository's Dockerfile to Cloud Run in the same region as Cloud SQL; attach the Cloud SQL instance.
5. Configure the service account, secret references, ingress, concurrency, minimum instances (start at zero if cold starts are acceptable), and maximum instances.
6. Set the public custom domain and verify managed HTTPS before announcing the store.
7. Test `/health` (process liveness) and `/ready` (database readiness), then perform authenticated customer/admin smoke tests.

Actual region availability, quotas, pricing, and database sizing must be checked in the target Google Cloud project before deployment.

## Release gate — do not announce launch yet

The current codebase is **not approved for production customer traffic**. These items remain release blockers:

- Hybrid marketplace checkout: `POST /api/orders` currently resolves cart items only from the Alfalak-owned `products.js` catalogue. Third-party seller products cannot complete checkout.
- Seller lifecycle: seller applications, approval, seller account activation, seller profile and product ownership are not consistently persisted in MySQL end-to-end. Seller product writes are not yet safely scoped to the authenticated seller.
- Order lifecycle: customer order history, order tracking, status updates and related admin views still contain JSON-store paths and are not fully reconciled with MySQL orders.
- Financial ledger: seller-specific sub-orders, commission accrual, payout reconciliation, refunds and COD settlement are not complete.
- Customer/account security: verify customer ownership binding for order creation and order retrieval, session/CSRF behavior, password policy, and all role boundaries with integration tests.
- Business operations: confirm real product catalogue/stock, delivery areas and charges, VAT/tax invoice requirements, returns/refunds policy, contact/support details, and privacy/terms with the operator.
- Quality: run automated integration tests against a disposable MySQL database, test Arabic RTL and mobile layouts, and complete a production smoke test after deployment.
- Repository history: the old `marketplace.json` file was deleted from the current tree but remains in Git history. Rotate any credentials that may have appeared in it. Rewrite history only after a coordinated backup and contributor freeze.

## Payment policy

Launch phase one with **Cash on Delivery only**. Visa/Mada and other online payment methods must remain disabled. Do not switch `MOYASAR_MODE` to live or represent an order as paid until checkout creation, provider signature verification, idempotent webhook processing, payment/order reconciliation, refunds, and test transactions are implemented and verified.

## Operational checklist

- [ ] Google Cloud billing owner and project confirmed
- [ ] Cloud SQL region, sizing, backup policy and recovery test confirmed
- [ ] Production secrets added through Secret Manager
- [ ] Admin account provisioned and MFA / access policy reviewed
- [ ] Custom domain, DNS and HTTPS verified
- [ ] Database migrations and backup restore tested
- [ ] Customer, seller and admin integration tests pass
- [ ] COD order and stock reservation tests pass
- [ ] Hybrid seller checkout and ledger tests pass
- [ ] Arabic RTL, mobile and accessibility checks pass
- [ ] VAT, delivery, returns and privacy content approved
- [ ] Security review and production smoke test signed off
