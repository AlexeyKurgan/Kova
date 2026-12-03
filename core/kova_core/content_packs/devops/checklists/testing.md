# Testing checklist

## Load

- [ ] Define the expected concurrency and latency budget.
- [ ] Test the critical path, not every page.
- [ ] Measure p95 and error rate.
- [ ] Identify the first bottleneck before optimizing.
- [ ] Record the test scenario and environment.

## Visual regression

- [ ] Stable fixtures and seed data.
- [ ] Screenshots at the supported breakpoints.
- [ ] Compare against an approved baseline.
- [ ] Review intentional changes before updating the baseline.
- [ ] Run in CI on the same browser and font set.

## Migration

- [ ] Forward migration on a production-like copy.
- [ ] Backward or documented rollback.
- [ ] Data integrity checks before and after.
- [ ] Application smoke test on the new schema.

## Security

- [ ] Auth and permission matrix.
- [ ] Injection, XSS, CSRF and SSRF checks.
- [ ] Secret and dependency scan.
- [ ] Payment webhook replay and idempotency.
