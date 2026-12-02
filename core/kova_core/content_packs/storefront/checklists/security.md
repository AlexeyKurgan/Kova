# Storefront security checklist

## Auth

- [ ] Argon2id or bcrypt with a current cost factor.
- [ ] Session cookie: HttpOnly, Secure, SameSite.
- [ ] Session rotation on login and privilege change.
- [ ] CSRF on state-changing requests.
- [ ] Rate limit on login, reset, verification and checkout.
- [ ] Single-use expiring reset tokens.

## Data

- [ ] Parameterized queries or ORM only.
- [ ] No secrets in the repository.
- [ ] PII minimisation and retention policy.
- [ ] Backups tested by restoring one.

## Payments

- [ ] Webhook signature verified.
- [ ] Idempotency key on order and refund creation.
- [ ] Amount checked on the server.
- [ ] No card data stored.
- [ ] Retry and replay safe.

## Web

- [ ] XSS-safe rendering.
- [ ] Security headers.
- [ ] Open redirect and SSRF reviewed.
- [ ] Dependency audit clean or accepted.
