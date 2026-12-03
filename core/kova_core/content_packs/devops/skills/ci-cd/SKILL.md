# CI/CD

- One pipeline definition in the repository.
- Same commands locally and in CI.
- Cache dependencies, not build output.
- Separate build, test and deploy stages.
- Secrets come from the CI secret store, never from the repository.
- Deploy only from a protected branch or tag.
- Every deploy has a rollback step.
- Failures notify a human channel with a link to the log.
