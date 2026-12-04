<p align="center">
  <img src="media/kova-cat.svg" width="92" alt="Kova the cat"/>
</p>

<h1 align="center">Kova Hub</h1>

<p align="center">
  <b>A local-first AI workspace for building games — with a cat who keeps the receipts.</b>
</p>

<p align="center">
  <a href="USER_GUIDE.md"><b>Read the User Guide →</b></a>
</p>

<p align="center">
  <img alt="Version 0.6.0" src="https://img.shields.io/badge/version-0.6.0-d8a657">
  <img alt="License MIT" src="https://img.shields.io/badge/license-MIT-blue">
  <img alt="Windows 10/11" src="https://img.shields.io/badge/Windows-10%2F11-0078d4">
  <img alt="UI: English, Ukrainian, Russian" src="https://img.shields.io/badge/UI-EN%20%7C%20UK%20%7C%20RU-5cc8a1">
</p>

<p align="center">
  <img src="media/screenshots/overview.png" alt="Kova Hub home screen" width="100%"/>
</p>

> [!NOTE]
> **Kova Hub 0.6.0** is a Windows 10/11 x64 release. macOS and Linux remain
> source-build previews. The installer is unsigned; every release ships with a
> SHA256 manifest.

## Contents

- [Why Kova](#why-kova)
- [User Guide](USER_GUIDE.md)
- [A quick look](#a-quick-look)
- [The Kova cycle](#the-kova-cycle)
- [Install](#install)
- [Your first project](#your-first-project)
- [Core ideas](#core-ideas)
- [Feature tour](#feature-tour)
- [AI providers](#ai-providers)
- [Local-first by design](#local-first-by-design)
- [Kova Editor](#kova-editor)
- [Documentation and videos](#documentation-and-videos)
- [Build from source](#build-from-source)
- [Known limits](#known-limits)
- [License](#license)

## Why Kova

Most AI tools are a chat box with a file picker. Kova is a **control room for a
real game project or web project**:

- the project stays a normal folder on your disk;
- every task has a goal, acceptance criteria and a review step;
- AI works in a snapshot or sandbox copy, not directly over your work;
- you see what the agent read, what it changed and what it cost;
- every accepted change can be traced, compared and rolled back.

The cat is not decorative. Kova is the mascot of a tool that watches the project,
keeps context and refuses to silently overwrite your files.

## A quick look

<table>
  <tr>
    <td width="50%"><img src="media/screenshots/chat.png" alt="Kova chat with skills and context"/><br/><sub><b>Chat</b> — project context, skills and slash commands.</sub></td>
    <td width="50%"><img src="media/screenshots/task-canvas.png" alt="Task Canvas with criteria and quality gates"/><br/><sub><b>Task Canvas</b> — the brief, criteria and quality gates in one place.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="media/screenshots/tasks.png" alt="Tasks grouped by module"/><br/><sub><b>Tasks</b> — modules, statuses and the next run.</sub></td>
    <td width="50%"><img src="media/screenshots/docs.png" alt="Kova documentation and videos"/><br/><sub><b>Docs</b> — 30 topics and 22 silent walkthrough videos.</sub></td>
  </tr>
</table>

## The Kova cycle

[![The Kova cycle: idea, Grill Me, blueprint, tasks, isolated run, review, ship](media/kova-cycle.gif)](media/kova-cycle.gif)

*A full loop: you describe the project, Kova interviews you, writes the brief and
feature map, creates the first tasks, runs an agent in an isolated copy, and waits
for a human decision before the change ships.*

The [interactive version](media/kova-cycle.html) is a self-contained HTML page
with the same animation. Open it locally in a browser, or publish it with GitHub
Pages if you want a live link.

## Install

### One command

Open PowerShell on Windows 10/11:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/AlexeyKurgan/Kova/main/install.ps1 | iex"
```

The script downloads the latest release, verifies the installer SHA256 against
the release `manifest.json`, installs it and launches Kova Hub.

### Manual install

Download the NSIS installer or MSI from
[GitHub Releases](https://github.com/AlexeyKurgan/Kova/releases/latest), then
compare the SHA256 with the same release manifest.

> [!IMPORTANT]
> Kova is not code-signed yet. Windows SmartScreen may warn about an unsigned
> app. The release manifest is the integrity check. No Python, Node.js, Rust or
> Visual Studio is required to run the installer.

## Your first project

1. **Create a project** or open an existing folder.
2. Pick the engine: Blender, Roblox, Godot, Unity (BETA), RPG Maker (BETA), Web or
   **No engine**.
3. Open **Agents** and connect one AI provider: a CLI, an API key, a local
   endpoint or Clipboard mode.
4. Create a task with a clear goal and measurable criteria, or start from a
   template.
5. Open the task in **Task Canvas**, choose a provider and run it.
6. Inspect the diff and checks in **Review**.
7. Accept the result, send it back for rework, or restore a snapshot.

New to Kova? Open **Documentation → Start onboarding** or watch the Home video
inside the app.

## Core ideas

| Concept | What it means |
| --- | --- |
| **Project** | A real folder on disk. Kova adds a readable `.hub/` service folder. |
| **Task** | A brief with a goal, acceptance criteria, constraints, skills and linked assets. |
| **Run** | One agent execution with a provider, model, isolation mode, snapshot and activity log. |
| **Review** | The gate between "the agent says it is done" and "the change is accepted". |
| **Snapshot** | A restore point for project files and Kova metadata. |
| **Memory** | Project brief, module cards, task summaries, decisions and a searchable index. |
| **Skill** | A reusable instruction set for Blender, code, engines or general work. |
| **Package** | An installable engine bridge, tool adapter, check, template or asset pack. |
| **Workflow** | A repeatable recipe that creates a chain of tasks instead of changing the project immediately. |

## Feature tour

### Home

- One composer for questions, ideas and changes.
- Project readiness, recent tasks, assets and Review at a glance.
- Quick actions for a plan, a recap, the next step or a new task.
- Skills, `/` commands and project context directly from the composer.
- A dotted workspace background for a design-tool feel.

### Projects

- Project cards with fixed-size covers and a draggable focal point.
- Engine, folder state, task counts and last activity.
- Rename, duplicate, export, archive and delete.
- Project switching without leaving the current view.

### Tasks and criteria

- Goals, constraints, acceptance criteria, modules and linked assets.
- Editable criteria at the draft stage — in the chat task card and in Task Canvas.
- Starter criteria by task type: code, document, design, model, animation,
  texture, effect, level and export.
- Task tabs for brief, work, checks, result and history.
- Trash, restore and permanent delete.
- A "why did this happen?" view built from the ledger, not from AI guesses.

### Chat

- Project-aware chat with a model/effort picker and attachments.
- **URL context** — paste a link and Kova reads it with a local headless
  Chromium/Edge, attaching readable text and a screenshot for any provider. Your
  browser opens only when you click a link or **Open in browser** on the
  attachment.
- **Research** — `/research <query>` searches the web, opens the top results,
  scrolls and expands the pages, and attaches a dossier with screenshots.
  `/research url1 url2` reads several pages directly. Add a quoted click target
  such as `нажми «Pricing»` or `click "Reviews"` to press that button or link.
  Local and private hosts are blocked; set `KOVA_BROWSER_ALLOW_HOSTS` for a
  strict host allowlist.
![Kova researches the Godot and Unity docs and answers in chat](media/browser-research.gif)

*`/research` reads the sources in headless Chrome, attaches screenshots, and answers in English.*

- **Import a skill** — `/skill-import <url>` previews a public `SKILL.md` or
  skill page, shows the detected license, and saves it after confirmation. The
  downloaded text is never executed.
- **Usage** — the chat header shows token usage for 1 hour, today and 30 days,
  plus the project budget and its remaining amount.
- **Skills** — pick one or several, see chips and an approximate token cost.
- **Slash commands** — `/skill`, `/skills`, `/grill-me`, `/research`,
  `/skill-import`, `/plan`, `/summary`, `/review`, `/model`, `/task`, `/help`.
- **`@` context** — mention a task, asset or project file and send it with the
  message.
- **Context panel** — see the project brief, tasks, skills, attachments and the
  estimated context size before sending.
- **Create task from answer** — turn any assistant reply into an editable task
  brief.
- **Repeat** — rerun the previous request with the current model.
- Quick prompts and a small local prompt library.

### Skills

- Categories for Blender, Code, Roblox, Unity, Godot and General.
- Built-in and user skills, protected skills and project overrides.
- Attach skills to a task or to a chat message.
- Skill instructions are injected into the run or chat context, visible in the
  composer and in the context panel.

### Task Canvas and runs

- Run profile: provider, model, role, effort, timeout and token budget.
- Four role presets: Architect, Developer, Reviewer and Security Reviewer.
- Direct, worktree and sandbox isolation.
- Live output, activity steps, cancellation and interrupted-run recovery.
- Run Quality Gate: structure rules, junk, duplicates, boundaries, dependency changes
  and a diff budget.
- Per-file acceptance in worktree and sandbox: apply selected, discard selected or
  apply everything.
- Next task, capsule and snapshot actions in the header.

### Review

- Queue and archive.
- File diffs, comments and image pins.
- Task quality gates, run Quality Gate and stale-check detection.
- Second opinion and manual acceptance with explicit confirmation.
- Accept, rework or archive; accepted changes can still be rolled back.

### Quality Gate and project discipline

- `project.rules.json` describes code, assets, docs, tests and forbidden folders.
- `allowed_paths` and `forbidden_paths` on every task are injected into the agent
  prompt and checked against the diff.
- Junk report: `.bak`, `.orig`, `.tmp`, copies, logs, dumps, empty files and duplicate
  hashes. Unrequested deletions and far-over-budget diffs are flagged too.
- Project hygiene scan in **Project → Checks**: duplicates, empty folders, naming issues, unmanaged
  assets and probably unused files. Findings go to the recycle bin, never direct delete.
- Diff budget: a run over the file or line limit is flagged before acceptance.
- Dependency manifests are flagged so a new package is a conscious decision.
- Every task gets a type-specific **Definition of Done**. Review returns 409 while
  items are open; a human can still force acceptance explicitly.
- **Project health** in **Project → Checks**: a score across structure, code, tasks, dependencies,
  tests, docs, TODOs and performance, with a short list of what to do next.
- **Architecture rules** in **Project → Architecture**: declare layers and forbidden import edges; Kova
  checks the import graph and shows violations.
- **Code graph** in **Project → Architecture**: existing components, usage counts, duplicate names and
  circular imports, so the agent reuses components instead of inventing new ones.
- **Changed outside Kova** in Files: added, modified and deleted files are detected
  against the project index; one click refreshes the index.
- **Dependencies** in **Project → Checks**: licenses, missing lockfile, unused production
  packages and an explicit `npm audit` run.
- **Validation commands** from the project profile are copied into a task, run from
  Task Canvas and stored with the task.
- **Godot scene diff** shows added, removed and changed nodes, properties and signals
  against the run snapshot. A headless bridge reads scenes with `SceneState`, and
  export runs `godot --headless --export-release` with a project preset.

### Project profile, packs and decisions

- `.hub/project-profile.json` stores the stack the **project** chose. Kova does not
  assume Next.js, Payload, Godot or any other stack.
- Optional content packs add skills, task templates, workflows and checklists without
  changing the core. Enable or disable them in **Project → Brief**. Skills from enabled packs
  appear in the Skills screen and chat picker as read-only pack skills. Tasks can be
  created from pack templates, and workflows can be imported from pack recipes.
- Built-in packs: Web Core, Storefront, Security, DevOps, Godot, Unity (BETA),
  Roblox, Blender Game Art, Definition of Done and Module Planning.
- 22 workflow recipes: auth, catalog, cart, checkout, payments, orders, admin, security
  audit, deploy, migration, bugfix, refactor, Godot scene/character/environment/UI/save/
  level/performance/export, Unity/Roblox features and module planning.
- `.hub/decisions.md` is an append-only decision log. The latest decisions are injected
  into agent and chat prompts. Record one in **Project → Decisions** or with `/decision` in chat.
- The Unity bridge is **beta** and read-only: it exposes project info, scene trees and
  prefab trees, and may behave incorrectly. File import and batch commands remain the
  fallback. Unreal support is temporarily hidden from the product UI: engine pickers,
  the package catalog, content packs, skills, editor extensions and MCP presets do not
  show it. The code and the read-only beta bridge remain for a future release.

### Assets and Blender

- Asset passports: versions, hashes, previews, metrics, licence, dependencies and
  export profiles.
- 3D viewer for GLB/glTF; Blender converts `.blend`, `.fbx` and `.obj`.
- Blender inspection, QA, preview renders and viewport screenshots.
- Engine contracts and import into Godot, Unity, RPG Maker and Web.
- Version comparison by metrics and scene changes.

### Memory and Diary

- Generated Project Brief and module cards.
- Full-text search across tasks, assets, chats, decisions and ledger events.
- Diary with 7/14/30-day activity, charts and a calendar.
- Localized brief and recap in English or Ukrainian.

### Team spaces

- Share a project through a synced folder or a Git branch.
- Immutable bundles with author, message and SHA256.
- Three-way file comparison; conflicts are never overwritten silently.
- Every apply is backed up, recorded and reversible.

### Packages, engines and workflows

- Package catalog with permissions, tools, checks and engine coverage.
- Built-in and marketplace packages with pinned downloads.
- Engine packages for Blender, Roblox, Godot, Unity, RPG Maker and Web.
- Godot 4.7 import, scene bridge and Windows export, plus the Roblox Studio bridge,
  are validated live. Unity remains BETA; Unreal is hidden from the UI.
- Workflows create linked tasks with steps, roles, skills and criteria.

### Safety, Snapshots, Night Shift and Doctor

- Snapshot before risky work; restore in one click.
- Egress guard, local-only mode, external path allowlists and process containment.
- Night Shift queues tasks for unattended runs and sends results to Review.
- Doctor checks the environment, ports, permissions, packages, secrets and disk.

## AI providers

Kova does not include AI models. Connect the tools you already use:

| Mode | Examples | Notes |
| --- | --- | --- |
| **CLI** | Codex CLI, Claude Code, Gemini CLI, OpenCode | Kova runs the installed command; you keep your CLI login. |
| **API** | OpenAI-compatible, Anthropic, Gemini, Azure, Vertex, Bedrock | Keys are stored in the OS keyring and never returned by the local API. |
| **Local** | Ollama, LM Studio, custom localhost endpoint | Works without a cloud key. |
| **Clipboard** | Any browser AI | Kova prepares a capsule; you paste the answer back. |
| **MCP** | stdio servers | Tools for the agent, not a model. Remote HTTP/SSE transport is not connected yet. |

Remote providers require explicit consent per project. Local-only mode blocks
them entirely. Token budgets use real provider-reported usage; runs without usage
are marked `unknown`, not zero.

## Local-first by design

- Project files live in your folder, not in a hidden database.
- Kova metadata lives in `.hub/` inside the project.
- Settings and provider configuration live in `%APPDATA%\KovaHub`.
- Secrets use Windows DPAPI, macOS Keychain or Linux Secret Service.
- Snapshots, Review, trash and the ledger make changes reversible.
- No Kova cloud account is required.

## Kova Editor

Kova Hub can launch **Kova Editor**, a local code editor with the **Kova Chat**
extension:

- project-aware chat inside the editor;
- `/skill`, `/skills`, `/grill-me`, `/research`, `/plan`, `/summary`, `/review`,
  `/model`, `/task` and `/help`;
- skill picker and removable skill chips;
- web links read in the background, with **Open in browser** on the attachment;
- `/research` for a multi-page dossier with search, scroll and expand;
- **Apply to project** for Grill Me proposals: brief, profile, packs, features
  and first tasks;
- Russian, English and Ukrainian UI language in Kova Chat settings;
- a reload of the editor window picks up extension updates.

## Documentation and videos

- **30 documentation topics** covering Home, install, chat, tasks, assets,
  Review, memory, team, safety, workflows, skills, packages, editor and settings.
- **22 silent walkthrough videos** with Russian, English and Ukrainian subtitles.
- Full **English and Ukrainian UI**; Russian remains available.
- Use `Ctrl+K` for search and commands.

Open **Documentation** in the app to browse topics, search or start onboarding.

## Build from source

Requirements: Node.js 20+, Python 3.11+, Rust, and the Tauri prerequisites for
your platform.

```bash
npm install
npm run core:install
npm run tauri dev
```

Useful checks:

```bash
npm run typecheck
npm run build
npm run e2e:smoke
npm run a11y:audit
npm run i18n:audit
python -m pytest core/tests -q
```

Release packaging is described in [`docs/RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md)
and `scripts/build.ps1`.

## Known limits

- Official installers are Windows 10/11 x64 only; macOS and Linux are source
  builds for now.
- The installer is unsigned.
- MCP transport is stdio only.
- Real paid-provider smoke tests require your own API keys and are not part of
  the default CI.
- A clean Windows machine install/update pass is still a release gate.
- The Unity bridge is **BETA** and may behave incorrectly; verify scene and prefab
  changes in the Unity editor. The Unreal bridge is hidden from the UI and is not part
  of the current support matrix. File import and batch commands are the fallback.
- Project hygiene and dependency reports are advisory. Kova never deletes project files
  directly; findings go to the recycle bin.
- Kova is an early preview: the data model and UI can still change.

## License

Kova Hub is released under the [MIT License](LICENSE). Third-party components,
engine marks and bundled skills are listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<p align="center">
  <sub>Made for people who ship games — and for one cat who checks the diff.</sub>
</p>
