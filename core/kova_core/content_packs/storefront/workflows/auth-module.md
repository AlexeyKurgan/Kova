# Auth module workflow

1. Decide: provider-managed auth, framework auth or custom.
2. Write the decision and its consequences in `.hub/decisions.md`.
3. Define tables, token lifetimes and session policy.
4. Create tasks: schema, hashing, register, login, session, CSRF, reset, verify, RBAC, account UI, tests.
5. Each task gets `allowed_paths`, criteria and validation commands.
6. Security review is mandatory before closing the module.
7. Run E2E: register, verify, login, reset, logout.
8. Record the final architecture and open risks.
