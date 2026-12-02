# Web architecture

## Rules

1. Organise by feature, not by file type. A feature owns its UI, state, API calls and tests.
2. Keep a one-way import direction: `app -> features -> shared`.
3. `shared` never imports a feature. A feature never imports another feature's internals.
4. Server-only code must not leak into a client bundle. Mark it explicitly and check the build.
5. Search the component registry before creating a component. If a close component exists, extend it.
6. A module exposes a small public API (`index.ts` or equivalent). Everything else is private.
7. No circular imports. If two modules need each other, extract the shared part.
8. Data access belongs to a repository/service layer, not to a UI component.

## Review questions

- Where does this module end and the next one begin?
- Which existing components and helpers could be reused?
- Is the new dependency worth its weight and license?
- Can the change be tested without a browser?
- Does the change keep the public API stable?
