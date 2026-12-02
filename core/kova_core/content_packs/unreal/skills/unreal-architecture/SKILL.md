# Unreal architecture

- Modules have explicit public/private dependencies in `.Build.cs`.
- `UCLASS`, `UPROPERTY` and `UFUNCTION` are used deliberately.
- Data assets are preferred over hard-coded values.
- Enhanced Input actions and contexts are assets.
- Gameplay code is split from UI (UMG) and editor utilities.
- Automation tests cover gameplay rules where possible.

## BETA warning

Level, actor and Blueprint edits through the bridge are experimental. Verify them in the
Editor and keep a snapshot before applying.
