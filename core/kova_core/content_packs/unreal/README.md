# Unreal (BETA)

The Unreal Python bridge is early and may behave incorrectly. File import and BuildCookRun
remain the fallback. Blueprints and levels are binary assets; never pretend a text diff is a
full review of them.

- Units are centimetres; Z is up and X is forward.
- Keep `Binaries`, `Intermediate`, `Saved` and `DerivedDataCache` out of tasks and diffs.
- Verify actor, component and Blueprint changes in the Unreal Editor.
