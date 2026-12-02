# Unity (BETA)

The Unity bridge is early and may behave incorrectly. File import and batch commands remain
the fallback. Do not let a failed bridge block project work.

- Scenes and prefabs are YAML with GUIDs and `.meta` files. Do not hand-edit them blindly.
- Prefer the Editor bridge for scene and prefab changes.
- Keep `Library`, `Temp`, `Logs` and `Builds` out of tasks and diffs.
