# Godot scenes

## Before editing a `.tscn`

1. Identify the scene root, its owner and the instanced child scenes.
2. Check scripts, exported properties, signals and resource references.
3. Prefer adding an instanced child scene over copying nodes.
4. Keep node names stable; other scenes may reference them.
5. Do not edit generated `.godot/` or imported files.

## Scene diff checklist

- [ ] Root type unchanged unless the task requires it.
- [ ] New nodes have an owner and a clear name.
- [ ] Scripts and resources resolve.
- [ ] Signals are connected once, not twice.
- [ ] The scene opens headless without errors.
- [ ] The change is visible in the scene tree, not only in text.
