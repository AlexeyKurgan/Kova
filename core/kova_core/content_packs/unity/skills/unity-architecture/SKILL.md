# Unity architecture

- Use assembly definitions to enforce module boundaries.
- Keep runtime, editor and test code in separate assemblies.
- Prefer ScriptableObjects for shared data.
- Prefabs are composed from small prefabs; avoid giant variant trees.
- New Input System actions are assets, not hard-coded key checks.
- Addressables for content that must load at runtime.
- Tests: EditMode for logic, PlayMode for scene behavior.

## BETA warning

Scene and prefab graph edits through the bridge are experimental. Verify every change in the
Unity Editor before accepting it.
