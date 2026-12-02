# Module planning

## Interview

Ask only questions that change the plan:

- Who uses this and what is the outcome?
- What data is created, read and deleted?
- What permissions and roles exist?
- Which external services are involved?
- What must be true for this to be production-ready?
- What is explicitly out of scope?

## Plan

1. Module boundary and public API.
2. Data model and migrations.
3. Server and client responsibilities.
4. Reused components and services.
5. Security and failure paths.
6. Task DAG with dependencies.
7. Definition of Done per task.
8. Validation commands.
9. Risks and rollback.

## Rules

- Do not create a task without a verifiable criterion.
- Do not create a dependency without a reason.
- Keep the first release smaller than the ideal architecture.
- Record the decision and its consequences.
