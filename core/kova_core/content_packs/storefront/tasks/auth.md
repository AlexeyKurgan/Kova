# Auth and customer account

## Criteria

- [ ] Email/password registration and login.
- [ ] Password hashing with Argon2id or bcrypt; no plaintext or reversible storage.
- [ ] Session cookie is HttpOnly, Secure and SameSite; session id rotates on login.
- [ ] CSRF protection on state-changing requests.
- [ ] Email verification and password reset with single-use, expiring tokens.
- [ ] Rate limits on login, reset and verification.
- [ ] Customer and admin auth are separate.
- [ ] Account page: profile, addresses, order history, logout.
- [ ] Tests: happy path, wrong password, expired token, rate limit, permission boundary.

## Out of scope

OAuth, 2FA and social login are separate tasks unless requested.
