# Roblox architecture

- Server owns health, currency, inventory, purchases and progression.
- Client owns input, camera, UI and prediction only.
- Validate every RemoteEvent and RemoteFunction on the server: types, ranges, ownership, rate.
- Never trust a client-provided price, item id or amount.
- DataStore writes are retried and session-locked.
- Use `--!strict` Luau where practical.
- Keep part counts and streaming in mind for large maps.
- Anti-exploit: no remote that grants arbitrary items or currency.
