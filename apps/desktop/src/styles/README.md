# Desktop CSS layout

- `tokens.css` — shared color, spacing and typography variables.
- `global.css` — import index for shared screen styles.
- `base.css` — reset, titlebar, window controls, generic buttons, fields and shared page scaffolding.
- `features/*.css` — one file per retained screen or feature group (chat, settings, packages, skills, diary, night, doctor, onboarding, editor, projects, assets).
- `../home/home.css` — import index for Home styles.
- `../home/styles/*.css` — Home split by area: layout, stage, canvas, tasks, memory, agents, composer, panels, sidebar tools.
- `../home/library.css`, `../home/library-team.css`, `../home/classic.css` — shared library/team pages and palette remapping for migrated screens.

`global.css` and `home.css` are intentionally import-only. Keep their import order when adding new files: later files may refine earlier screen styles.
