# Testing

## Test pyramid

- Unit: pure functions, validation, pricing, permissions.
- Integration: API handler + database, component + form, repository + schema.
- E2E: the critical user path only (sign in, buy, admin edit).

## Rules

- A bug fix starts with a failing regression test.
- Test behavior and contracts, not implementation details.
- Use realistic data builders, not copy-pasted fixtures.
- Every test must be deterministic. No real network, no clock-dependent assertions.
- A test that cannot fail is not a test.
- Run the same commands locally and in CI.

## Minimum for a feature

1. Happy path.
2. One validation error.
3. One permission or boundary case.
4. One regression case for the bug being fixed.
