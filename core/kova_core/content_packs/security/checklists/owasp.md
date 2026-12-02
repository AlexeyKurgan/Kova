# OWASP-oriented checklist

## Access

- [ ] Every endpoint checks authentication and authorization.
- [ ] Tenant or owner checks cannot be bypassed by an id in the request.
- [ ] Admin routes are separate and rate-limited.

## Input

- [ ] Validation at the boundary.
- [ ] Parameterized queries or ORM.
- [ ] Output encoding for HTML, attributes and URLs.
- [ ] File upload type, size and content checks.
- [ ] SSRF allowlist for outbound URLs.

## Session and secrets

- [ ] Secure cookie flags and rotation.
- [ ] CSRF protection.
- [ ] Secrets outside the repository.
- [ ] Logs exclude secrets and sensitive PII.

## Dependencies

- [ ] Lockfile committed.
- [ ] Audit reviewed.
- [ ] New dependency has a license and maintenance check.
