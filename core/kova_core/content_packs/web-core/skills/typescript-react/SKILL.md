# TypeScript and React

## TypeScript

- `strict: true`, no implicit `any`, no unchecked index access.
- Prefer discriminated unions over boolean flags.
- Validate data at the boundary (API, form, storage) instead of trusting a cast.
- Keep domain types separate from transport types when they diverge.

## React

- One component, one reason to change. Split at roughly 150-200 lines, not at an arbitrary number.
- Props are explicit. Avoid spreading unknown objects into DOM nodes.
- Keep state as local as possible. Lift it only when two siblings need it.
- Derive values instead of duplicating state.
- Effects synchronise with the outside world; they are not a place for business logic.
- Every list has a stable key. Every form has validation and an error state.
- Reuse the project design system. Do not create a second button, modal or input.

## Performance

- Measure before optimizing.
- Avoid unnecessary client components in server-rendered frameworks.
- Keep bundle growth intentional and visible in the diff.
