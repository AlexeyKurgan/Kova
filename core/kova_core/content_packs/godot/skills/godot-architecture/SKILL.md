# Godot architecture

## Layout

- `scenes/` - composable scenes grouped by feature.
- `scripts/` - reusable scripts and components.
- `resources/` - shared `.tres` data.
- `ui/` - menus, HUD and themes.
- `assets/` - imported models, textures and audio.
- `tests/` - GUT or headless smoke scripts.

## Rules

- Prefer scene composition over deep inheritance.
- One scene owns one behavior. Reuse child scenes instead of duplicating nodes.
- Use signals for upward communication; use exported references or an autoload for shared services.
- Keep autoloads small and explicit. No global god objects.
- Use typed GDScript (`var speed: float = 0.0`, typed arrays and signals).
- Cache `@onready` nodes. Do not call `get_node()` in `_process`.
- Free nodes you create, and disconnect signals when the receiver can outlive the sender.
- Save/load data has a version field and migrations.
