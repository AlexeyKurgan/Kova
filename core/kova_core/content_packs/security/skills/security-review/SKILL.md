# Security review

## Method

1. Map the trust boundaries: browser, API, database, queue, provider webhook.
2. List every input and where it is validated.
3. Check authentication, authorization and tenancy on every server path.
4. Check secrets, logs and error messages.
5. Check dependency and supply-chain risk.
6. Report by severity with an exploit scenario and the smallest fix.

## Severity

- Critical: remote takeover, payment manipulation, mass data exposure.
- High: account takeover, privilege escalation, injection with data access.
- Medium: limited data exposure, CSRF, missing rate limit.
- Low: hardening and defense in depth.

Do not approve auth, payment or data changes without evidence.
