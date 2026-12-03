<p align="center">
  <img src="media/kova-cat.svg" width="76" alt="Kova the cat"/>
</p>

<h1 align="center">Kova Hub — User Guide</h1>

<p align="center">
  <b>Everything you need to go from an empty folder to a reviewed, working game project.</b>
</p>

<p align="center">
  <a href="README.md">← Back to README</a>
</p>

<p align="center">
  <img src="media/screenshots/overview.png" alt="Kova Hub home screen" width="100%"/>
</p>

> [!TIP]
> This guide uses the **English UI labels**. The same actions are available in
> Ukrainian and Russian from **Settings → Language**.

## Contents

1. [What you need](#1-what-you-need)
2. [Install and update](#2-install-and-update)
3. [First launch](#3-first-launch)
4. [The interface](#4-the-interface)
5. [Home](#5-home)
6. [Projects and covers](#6-projects-and-covers)
7. [Chat](#7-chat)
8. [Tasks and acceptance criteria](#8-tasks-and-acceptance-criteria)
9. [Task Canvas and runs](#9-task-canvas-and-runs)
10. [Review](#10-review)
11. [Assets and Blender](#11-assets-and-blender)
12. [Skills](#12-skills)
13. [Workflows](#13-workflows)
14. [Packages and engines](#14-packages-and-engines)
15. [Memory and Diary](#15-memory-and-diary)
16. [Team spaces](#16-team-spaces)
17. [Safety and snapshots](#17-safety-and-snapshots)
18. [Night Shift](#18-night-shift)
19. [Doctor and notifications](#19-doctor-and-notifications)
20. [Agents and providers](#20-agents-and-providers)
21. [Kova Editor chat](#21-kova-editor-chat)
22. [Settings and languages](#22-settings-and-languages)
23. [Documentation and videos](#23-documentation-and-videos)
24. [Keyboard shortcuts](#24-keyboard-shortcuts)
25. [Troubleshooting](#25-troubleshooting)
26. [Data, backup and uninstall](#26-data-backup-and-uninstall)
27. [Known limits and glossary](#27-known-limits-and-glossary)
28. [Quality Gate, packs and decisions](#28-quality-gate-packs-and-decisions)

---

## 1. What you need

- Windows 10 or 11 x64 for the official installer.
- A game project in a normal folder, or an empty folder for a new project.
- At least one AI provider:
  - a CLI such as Codex, Claude Code, Gemini CLI or OpenCode;
  - an API key for an OpenAI-compatible, Anthropic or Gemini provider;
  - a local endpoint such as Ollama or LM Studio;
  - or Clipboard mode for a browser AI.
- Optional: Blender 4.2+ for asset inspection, previews and conversion.
- Optional: Git for worktrees, history and team spaces.

Python, Node.js, Rust and Visual Studio are **not** required to run the
installer.

## 2. Install and update

### One command

Open PowerShell and run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/AlexeyKurgan/Kova/main/install.ps1 | iex"
```

The script:

1. finds the latest published release;
2. downloads the NSIS installer;
3. verifies its SHA256 against `manifest.json`;
4. removes Mark-of-the-Web;
5. installs silently;
6. launches Kova Hub.

### Manual install

Download the NSIS installer or MSI from
[GitHub Releases](https://github.com/AlexeyKurgan/Kova/releases/latest). Compare
the file hash with the release manifest before running it.

> [!IMPORTANT]
> The installer is unsigned. Windows SmartScreen may show a warning. The SHA256
> manifest is the integrity check for this release.

### Update

Install a newer release over the current version. Projects, `.hub` folders,
settings and provider configuration are kept. Create a snapshot before a large
upgrade if the project matters.

## 3. First launch

1. **Create project** or **Open folder**.
2. Choose an engine: Blender, Roblox, Godot, Unity (BETA), RPG Maker, Web or
   **No engine**.
3. Open **Agents** and connect a provider.
4. Create a task with a goal and criteria, or pick a template.
5. Open the task in **Task Canvas** and run it.
6. Review the diff and checks.
7. Accept the result, rework it or restore a snapshot.

Kova creates a `.hub/` folder inside the project. It stores tasks, assets,
memory, snapshots and the ledger there. Your source files stay where they are.

## 4. The interface

![Kova Hub home](media/screenshots/overview.png)

| Area | What it does |
| --- | --- |
| **Left sidebar** | Home, Tasks, Assets, Files and your selected tools. The button at the top collapses it to icons only. |
| **Top bar** | Project breadcrumb, search and commands (`Ctrl+K`), notifications, theme, settings and the right panel toggle. |
| **Main area** | The current screen, chat, task or canvas. |
| **Right panel** | Project pulse, readiness, tasks, assets, sessions and context. Hide it with the panel button in the top bar. |
| **Bottom dock** | Quick project status and recent activity where enabled. |

### Useful layout controls

- **Collapse the left sidebar** → icons only; click again to expand.
- **Hide the right panel** → more room for the current screen.
- **Hide the chat header** → the conversation uses the full height; a small
  floating button brings the header back.
- **Search and commands** → `Ctrl+K`.

## 5. Home

Home is the quick entry point:

- **What are we building today?** — ask a question, describe a change or start a
  task.
- **Project readiness** — stack, tools, dependencies and missing pieces.
- **Continue with Kova** — the current project recap and next suggestion.
- **My tools** — the shortcuts you use most.
- **Project context** — opens project memory and context.
- **Quick actions** — create a task, import an asset or make a snapshot.

The Home composer also supports:

- **Skills** — attach one or more skills before opening a full chat.
- **`/` commands** — the same command menu used in Chat.
- **Attachments and voice input**.
- **Links** — paste an `http(s)` URL and Kova reads the page with the local
  headless Chromium/Edge, attaching the readable text and a screenshot to the
  message. The browser stays out of the way: it opens only when you press
  **Open in browser** on the attachment or click a link. Private and local
  addresses are rejected.
- **Skill import** — `/skill-import <url>` previews a public `SKILL.md` or skill
  page, detects the license and saves it only after confirmation. The text is
  stored as a skill and is never executed.
- **Research** — `/research <query>` searches the web and opens the top results;
  `/research url1 url2` reads several pages directly. Kova scrolls the pages,
  expands "show more" areas, closes cookie banners and attaches a dossier with
  text and screenshots. Add a quoted click target, for example
  `нажми «Pricing»` or `click "Reviews"`, to press that button or link on each
  page. Search uses the same local headless Chrome; set
  `KOVA_BROWSER_ALLOW_HOSTS` to restrict navigation to specific domains.
![Browser research](media/browser-research.gif)

- **Limits** — open **Лимиты** in a chat header for Kova usage in the last hour,
  today and 30 days, project budget, provider rate-limit headers, and OpenCode
  local usage/quota snapshots. Subscription remaining is shown only when the
  provider exposes it locally or via an API.
- **Model and effort selection**.

## 6. Projects and covers

Open **Projects** from the workspace menu or the tool list.

- Cards show the engine, task counts, assets and whether the folder exists.
- **Cover** — choose an image, then drag it inside the fixed cover frame to pick
  the focal point. The position is saved per project.
- **Rename**, **Duplicate**, **Export** and **Delete** are in the card menu.
- A project is a folder. Moving or deleting the folder outside Kova is reflected
  in the card state.

## 7. Chat

![Kova chat](media/screenshots/chat.png)

Open **Chats** from the sidebar or start a chat from Home.

### Providers and models

Use the model pill in the composer to choose:

- provider;
- model;
- effort level.

The chat list contains chat-capable models. Image, embedding, TTS and research
models are filtered out.

### Skills in chat

1. Click **Skills** in the composer or type `/skill`.
2. Search by name or category.
3. Select one or several skills.
4. Chips appear above the input with an approximate token cost.
5. Choose the scope: **for the whole chat** or **only this message**.
6. Remove a skill with `×`.

Skills are instructions, not attachments. They change how Kova answers and are
recorded with the message.

### Slash commands

Type `/` at the start of an empty composer:

| Command | Action |
| --- | --- |
| `/skill` | Open the skill picker. |
| `/skills` | Open the active skills and context panel. |
| `/grill-me` | Start the project discovery interview before coding. |
| `/research` | Search the web or read several URLs, scroll/expand pages and attach a dossier with screenshots. |
| `/skill-import` | Preview a public skill URL, show its license and import it after confirmation. |
| `/plan` | Insert a planning prompt. |
| `/summary` | Insert a chat summary prompt. |
| `/review` | Insert a criteria/quality-gate review prompt. |
| `/resume` | Build a factual project handoff. |
| `/decision` | Record a project decision. |
| `/model` | Open the model picker. |
| `/task` | Turn the last answer into an editable task brief. |
| `/help` | Show all commands. |

Commands never change the project without confirmation.

### Context

The **Context** button shows what Kova is working with:

- project brief and memory;
- tasks in context;
- selected skills;
- attachments;
- explicit `@` references;
- an approximate token estimate.

Use **`@`** in the composer to mention a task, asset or project file. The
selected item appears as a chip and is added to the chat prompt.

### Create a task from an answer

- If Kova proposes a task, the card has **Edit brief**, **Confirm** and **Reject**.
- **Edit brief** opens the title, goal, type, module and criteria editor.
- Under any assistant answer, **Create task** opens the same form prefilled with
  that answer.
- **Repeat** reruns the previous request with the current model.

### Remote provider consent

The first request to a remote provider asks for permission. Consent is stored per
project and provider. Local endpoints do not ask. In local-only mode, remote
providers are blocked.

## 8. Tasks and acceptance criteria

Open **Tasks** to see all work grouped by module.

### Create a task

1. Click **New task**.
2. Enter a title and goal.
3. Choose type and module.
4. Add acceptance criteria — one per line — or click **Use starter criteria**.
5. Create the task.

Criteria are concrete checks, not a wish list. Good criteria are:

- specific;
- verifiable;
- independent of each other;
- limited to what the agent can actually produce.

### Edit criteria

- **Draft / Ready** task → open Task Canvas → **Edit criteria**.
- Chat task card → **Edit brief**.
- After the first run, criteria are treated as the acceptance contract. Change
  them only with a clear reason and a snapshot.

### Starter criteria

The starter set depends on the task type:

- **Code** — build passes, no unnecessary dependencies, only relevant files,
  launch instructions.
- **Document** — structure, sourced facts, no invented claims, next steps.
- **Model** — triangle budget, materials, scale, import readiness.
- **Animation** — duration, frame rate, loops, bone names.
- **Texture / effect / level / export / design** — format, budgets, checks and
  review evidence.

You can edit or delete any starter criterion.

### Task states

| State | Meaning |
| --- | --- |
| **Draft** | Being written; criteria are editable. |
| **Ready** | Ready to run. |
| **Working** | An agent is running. |
| **Checking** | Checks or review preparation. |
| **Review** | Waiting for your decision. |
| **Done** | Accepted. |
| **Blocked** | Needs a decision or a fix. |
| **Archived** | Removed from the active list. |

## 9. Task Canvas and runs

![Task Canvas](media/screenshots/task-canvas.png)

Task Canvas is the working surface for one task.

- **Header** — Capsule, Snapshot, Review and the task menu.
- **Plan** — steps and progress.
- **Quality** — run, artefacts, files, code, criteria and pipeline checks.
- **Criteria** — check them as you verify the result.
- **Result** — previews, diffs and artefacts.
- **Review** — accept, rework or archive.
- **Next task** — continue the chain.

### Run a task

1. Choose provider, model, effort, timeout and token budget.
2. Pick the isolation mode: **Direct**, **Git worktree** or **Sandbox**.
3. Click **Run**.
4. Watch the activity and live output.
5. Stop the run if needed; already written changes stay in the isolated copy.
6. Open **Review** when it finishes.

### Isolation modes

| Mode | Where the agent writes | Best for |
| --- | --- | --- |
| **Direct** | The project folder, with a snapshot first | Small, trusted changes. |
| **Git worktree** | A separate Git worktree | Code work with a clean diff. |
| **Sandbox** | A copy of the project | Risky or experimental runs. |

## 10. Review

Review is the gate between an agent result and your project.

- **Queue** — new results; **Archive** — accepted or closed results.
- **Diff** — added, modified and deleted files with unified patches.
- **Checks** — quality gates, failures and stale-check detection.
- **Comments and pins** — leave feedback on the result or an image.
- **Second opinion** — ask another model to critique the result.
- **Accept** — apply the result; with failed checks, confirmation is explicit.
- **Rework** — send the task back with feedback.
- **Rollback** — return to a snapshot if the result is not acceptable.

Accepted changes are recorded in the ledger and can be traced later.

## 11. Assets and Blender

Open **Assets** to manage models, textures, audio, animations and references.

### Asset passport

Each asset stores:

- current version and file hash;
- preview and 3D viewer;
- Blender metrics;
- per-version checks;
- origin, licence and dependencies;
- linked tasks;
- engine contract;
- export profiles.

### Import and versions

1. Click **Import asset**.
2. Choose the file.
3. Set the type, engine and licence if needed.
4. Link the asset to a task.

A new version keeps the old one. Compare versions by metrics or by scene
changes: objects, transforms, materials and triangle counts.

### Engine import

Install the engine package in **Packages**, open the asset and use **Import into
engine**. Godot and Unity can also run a headless/batch reimport. Unreal is hidden
from the 0.6.0 UI.

### Blender

1. Install Blender 4.2+ and open it once.
2. Kova installs the `kova_bridge` add-on.
3. Open an asset and choose **Inspect in Blender**.

Kova can inspect geometry, calculate metrics, render previews, capture viewport
screenshots, run QA and convert `.blend`, `.fbx` or `.obj` to GLB.

If Blender is not detected, set `KOVA_BLENDER` to the full path of the Blender
binary.

## 12. Skills

Open **Skills** to browse instruction sets for Blender, code, engines and general
work.

- **All / categories** — filter by Blender, Code, Roblox, Unity, Godot and
  General.
- **Search** — find by name or description.
- **List / grid** — switch the layout.
- **New skill** — write your own instructions in Markdown.
- **Protect from AI** — prevent the agent from editing a skill.
- **Protected / System / Active** badges show the source and state.

Skills can be attached to:

- a task — the instructions are included in the run prompt;
- a chat message — the instructions are included in the chat context.

## 13. Workflows

Open **Workflows** for repeatable task recipes.

- **Built-in** — character, weapon, animation, code, release and other common
  recipes.
- **Custom** — your own steps, criteria, roles and skills.
- **Run workflow** — creates a chain of tasks; it does not change the project
  immediately.
- Each step can require approval before the next task starts.

Use workflows when the process matters as much as the result.

## 14. Packages and engines

Open **Packages** to add engines, tools, checks, templates and asset packs.

- **Installed**, **Available** and **Marketplace** tabs.
- Package permissions are shown before install.
- Marketplace downloads are pinned with SHA256.
- Import a local `.zip` with `kova-package.json`.
- Enable, disable or uninstall a package.

Engine packages add:

- project detection;
- asset contracts;
- import folders;
- optional native reimport.

## 15. Memory and Diary

### Memory

Memory is the project's long-term context:

- generated **Project Brief**;
- module cards;
- task summaries;
- decisions and recent files;
- full-text search across tasks, assets, chats and ledger events.

The brief is regenerated from real project data and can be localized in English
or Ukrainian.

### Diary

Diary shows activity by day:

- tasks created and completed;
- assets imported;
- reviews accepted;
- snapshots;
- charts and a calendar;
- 7/14/30-day range.

Use it to see what actually happened, not just what is open.

## 16. Team spaces

Team spaces let several machines work on one project without a Kova server.

Two transports:

- **Shared folder** — OneDrive, Dropbox, iCloud Drive, Nextcloud, NAS.
- **Git** — a dedicated branch on a remote.

Publishing creates an immutable `.kovaproj` bundle with author, message and
SHA256. Incoming work is compared file by file. Conflicts are never overwritten
silently: choose local or team version for each file. Every apply is backed up,
recorded and reversible.

## 17. Safety and snapshots

Open **Safety** for project protection.

- **Isolation** — Direct, Git worktree or Sandbox.
- **Network guard** — allowlist domains for CLI chat and tasks.
- **Local-only mode** — block remote providers.
- **Snapshots** — manual and automatic restore points.
- **Backup** — create a copy before risky work.
- **External paths** — explicitly allow read-only paths outside the project.

A snapshot can be restored from the Snapshots screen or from Task Canvas.
Restoring creates a new snapshot of the current state first.

## 18. Night Shift

Night Shift runs a queue of tasks while Kova is open.

1. Add tasks to the queue.
2. Set start time, provider and maximum runs.
3. Enable **Stop on error** if you want a safe stop.
4. Start the shift.

Each run gets a snapshot; results go to Review and are never applied
automatically. The morning report lists every task and its status.

The scheduler runs only while Kova Hub is open.

## 19. Doctor and notifications

### Doctor

Doctor checks:

- `.hub` structure;
- Git, Blender, Roblox, editor;
- packages and project engine;
- write permissions and disk space;
- Kova ports;
- isolation, network guard, secrets and core token;
- snapshots and trash.

Use **Repair** for safe structural fixes and **Export diagnostics** for a JSON
report.

### Notifications

The bell opens the notification center:

- task, asset, package, AI and system events;
- 24 hours / 7 days / 30 days / all;
- category filters;
- mute a category.

## 20. Agents and providers

Open **Agents** to manage providers and routing.

### Provider types

- **CLI** — Codex, Claude Code, Gemini CLI, OpenCode, custom command.
- **API** — OpenAI-compatible, Anthropic, Gemini, Azure, Vertex, Bedrock.
- **Local** — Ollama, LM Studio, custom endpoint.
- **Clipboard** — no provider connection; use a browser AI.

### Provider safety

- API keys are stored in the OS keyring, not in project files.
- CLI logins stay with the CLI; Kova does not receive them.
- Remote providers require consent.
- Local-only mode blocks external requests.
- A failed provider can be replaced without changing the task.

### Limits and roles

- Project token budget.
- Per-provider budget and 80% warning.
- Real usage only; unknown usage is marked as `unknown`.
- Routing rules by task tag.
- Reusable roles that add prompt instructions.

## 21. Kova Editor chat

Kova Hub can launch **Kova Editor**. Its **Kova Chat** panel includes:

- project-aware chat;
- `/skill`, `/skills`, `/grill-me`, `/research`, `/plan`, `/summary`, `/review`,
  `/model`, `/task`, `/help`;
- skill picker and removable chips;
- web links read in the background; **Open in browser** on the attachment opens
  the page externally;
- `/research` for a multi-page dossier with search, scroll and expand;
- Grill Me proposals show an **Apply to project** card for the brief, profile,
  packs, features and first tasks;
- **Settings → Language**: Russian, English, Ukrainian.

The editor extension is updated by Kova Hub when the editor starts. If the panel
does not show the new commands, reload the editor window.

## 22. Settings and languages

Open **Settings** from the gear in the top bar. Settings contains only Kova
preferences: appearance, chat, work mode, language, accessibility and updates.

Project tools live in the **Project** screen, available from the project menu or
from the customizable Home tools. It contains Brief, Features, Checks,
Architecture, Decisions and Style tabs.

If the profile is empty, the **Quick project start** card offers **Grill Me**:
a short interview that turns the idea into a project brief, feature map, stack,
packs and first tasks. You can start it from any chat with `/grill-me` and
review or correct the structured result in the conversation.

- **Appearance** — dark/light, density, font scale.
- **Language** — English, Ukrainian, Russian.
- **Behavior** — Enter to send, confirmations, auto snapshots.
- **Providers** — defaults and limits.
- **About** — version, update check, release channel.

The language applies to the UI, documentation topics, video player labels and
localized core content. Kova Chat in Kova Editor has its own language selector.

## 23. Documentation and videos

Open **Documentation** in the sidebar.

- 30 topics from install to advanced workflows.
- Search by section, action or tool.
- 22 silent walkthrough videos.
- Subtitles: **RU / EN / UK**.
- Start onboarding from the documentation hero.

The videos are silent by design; switch subtitles in the player bar.

## 24. Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` | Search and commands |
| `Enter` | Send message (configurable) |
| `Shift+Enter` | New line |
| `Ctrl+Enter` | Send when Enter is set to new line |
| `Ctrl+V` | Paste a screenshot/file into chat |
| `Esc` | Close menu, picker or modal |
| `↑ / ↓` | Move through a menu |
| `Tab` | Accept the highlighted command |

## 25. Troubleshooting

### Kova Core is offline

1. Open **Doctor**.
2. Check the Kova Core port.
3. Restart Kova Hub.
4. If the problem persists, export diagnostics.

### CLI provider is not found

- Install the CLI and sign in.
- Open a new terminal and check the command.
- Fully restart Kova Hub — PATH is read at startup.
- Or set the full path in the provider settings.

### Blender is not detected

- Install Blender 4.2+.
- Open Blender once.
- Set `KOVA_BLENDER` to the full path.
- Restart Kova Hub.

### A task produced no files

- Check **Quality → Files**.
- The agent may have worked in a sandbox or worktree. Apply the result from
  Review first.
- Check the run log and provider error.

### A check is stale

The result changed after the check ran. Replay the check before accepting.

### The UI language did not change

- Apply the language in **Settings**.
- Reload the window if a screen was already open.
- Kova Editor chat has a separate language setting.

## 26. Data, backup and uninstall

| Data | Location |
| --- | --- |
| Project files | Your project folder |
| Kova metadata | `<project>/.hub/` |
| Settings and providers | `%APPDATA%\KovaHub` |
| Secrets | OS keyring; DPAPI on Windows |
| Snapshots | `<project>/.hub/snapshots` |
| Logs and diagnostics | Export from Doctor |

Back up a project by copying the folder or exporting `.kovaproj`. A snapshot is
for rollback inside Kova, not a replacement for an external backup.

Uninstalling Kova does **not** delete project folders. Remove `.hub` manually only
if you are sure you no longer need task history, snapshots or memory.

## 27. Known limits and glossary

### Known limits

- Official installers: Windows 10/11 x64.
- Installer is unsigned; verify SHA256.
- MCP transport: stdio only.
- Real paid-provider tests require your own keys.
- Clean-machine install/update is a release gate, not an automated guarantee.
- The Unity bridge is **BETA** and may behave incorrectly; verify scene and prefab
  changes in the Unity editor. Unreal is hidden from the 0.6.0 UI. File import and
  batch commands are the fallback.
- Quality Gate and hygiene findings are advisory; Kova never deletes project files
  directly.
- Early preview: data model and UI can change.

### Glossary

| Term | Meaning |
| --- | --- |
| **Agent** | An AI provider plus model, effort and tool policy. |
| **Brief** | The task title, goal, criteria, constraints and context. |
| **Capsule** | A prompt package for an external AI. |
| **Criteria** | The checks that define acceptance. |
| **Isolation** | Where an agent writes: project, worktree or sandbox. |
| **Ledger** | The append-only record of important actions. |
| **Review** | The acceptance gate for an agent result. |
| **Run** | One execution of a task by an agent. |
| **Skill** | Reusable instructions for an agent. |
| **Snapshot** | A restore point for project and Kova state. |
| **Workflow** | A repeatable recipe that creates linked tasks. |

## 28. Quality Gate, packs and decisions

### Quality Gate

Quality Gate is the layer between an agent run and the project. It answers three
questions before you accept a result:

1. Is every changed file in a place where the project expects it?
2. Did the agent leave junk, duplicates, empty files or unexpected binaries?
3. Did the run stay inside the task boundaries and the diff budget?

The rules live in `project.rules.json` at the project root. Open
**Project → Checks → Quality Gate** to edit them:

```json
{
  "version": 1,
  "enabled": true,
  "folders": {
    "code": ["src", "app", "components", "lib"],
    "assets": ["assets", "public"],
    "docs": ["docs"],
    "tests": ["tests", "e2e"],
    "forbidden": ["node_modules", "dist", ".next", "build"]
  },
  "naming": {
    "components": "PascalCase",
    "assets": "snake_case",
    "docs": "kebab-case"
  },
  "budgets": {
    "maxFiles": 40,
    "maxLines": 2000
  },
  "dependencies": {
    "requireApproval": true
  }
}
```

The file is optional. Kova uses safe defaults until you save your own rules.

### The run report

Every run stores a Quality Gate report. Open a task and look at **Changed files**:

- **Quality Gate** summarizes junk, duplicates, boundary issues and the budget.
  Deleting a file that the task never mentioned is flagged, and a diff far over the
  budget gets a "split the task" warning.
- Each file has a severity: clean, attention or blocked.
- Blocked files are not selected automatically.
- Click a file name to open its diff.

The result is also shown in **Review → Quality Gate запуска**, so you can see the
same report at the acceptance stage.

### Definition of Done

Every new task gets a short checklist based on its type: code, document, design,
model, texture, animation, effect, level or export. The checklist is shown in
Task Canvas with a progress counter and is injected into the task capsule.

Review checks the list before accepting:

- while items are open, `Accept` returns **409 Definition of Done не закрыт**;
- mark the items done as you verify the evidence;
- **Accept anyway** is the explicit human override;
- `Apply template` restores the default list for the task type.

The checklist is evidence-oriented, not ceremonial. If an item cannot be verified,
the task is not done yet.

### Per-file acceptance

Per-file acceptance works when the project uses **worktree** or **sandbox**
isolation:

1. Select the files you want to keep.
2. Press **Apply selected**.
3. Use **Discard selected** for files that should not reach the project.
4. Press **Apply all** only when the whole diff is clean.

Kova creates a snapshot before applying. Unselected files stay in the worktree until
you apply or discard them. Direct mode writes into the project immediately, so it
cannot offer selective acceptance; use it only for trusted quick edits.

### Task boundaries

A task can declare where the agent may work:

- **Allowed to change** — one path or glob per line, for example `src/` or
  `app/**`.
- **Forbidden to change** — for example `dist/`, `.env` or `src/generated/`.

Open a task and use **Task boundaries → Edit**. The boundaries are added to the
agent prompt and checked against every changed file. An empty allowed list means any
folder except the forbidden ones.

### Project hygiene scan

**Project → Checks → Quality Gate → Check project** scans the whole project for:

- backups, temporary files, copies, logs and local databases;
- empty files and empty folders;
- duplicate files by SHA256;
- naming violations;
- assets without a passport;
- files that are probably unused.

Review the list, untick anything you want to keep, and press **Move to bin**. Kova
never deletes project files directly. Secrets are reported but not selected for
deletion.

### Godot bridge and export

Kova can install a read-only Godot bridge at `addons/kova_bridge/kova_bridge.gd`. It
runs headless and reads the scene with `PackedScene.get_state()` without instantiating
it or running gameplay code.

**Packages → Godot Core → Scenes** also contains an export block: choose the preset
name from `export_presets.cfg` and the output path, then press **Export**. Kova runs
`godot --headless --export-release <preset> <output>` and reports the artifact size.
Export presets and templates are still your project's responsibility.

If Godot is portable and not on PATH, open **Packages → Godot Core → Scenes**, enter
the full executable path and press **Save path**. Kova stores it in
`.hub/engine-paths.json` for this project.

### Godot scene diff

When a run changes a `.tscn` file, the file row in Task Canvas gets a **Scene**
button. It compares the scene before the run (from the snapshot) with the current
version and shows:

- nodes added, removed and changed;
- property changes such as `position` or `visible`;
- signal connections added or removed;
- external resources added or removed.

This is a structural diff, not a replacement for opening the scene in Godot. Use it to
catch accidental node deletion, duplicated signals or a moved root before accepting.

### Validation commands

Project validation commands live in **Project → Brief → Project profile** as label/command
pairs: `lint`, `typecheck`, `test`, `build`, `e2e`, `audit`, `smoke` or anything the
project needs.

In Task Canvas, open **Checks**:

- **From profile** copies missing commands into the task;
- **Run checks** executes them in the project;
- the latest status per command is stored with the task and visible in Review.

Kova does not invent commands. If the project has no command for a category, the task
simply has no check for it.

### Dependencies

**Project → Checks → Dependencies** reads `package.json` and installed package metadata:

- production and dev counts;
- total installed package size;
- lockfile presence;
- license status: permissive, copyleft or unknown;
- production packages that are not found in the source text;
- an explicit **npm audit** button (network, only when you press it).

Kova does not install packages, edit `package.json` or run audit automatically.
A missing lockfile and every risk lower the project health score.

### Where we stopped

`/resume` in chat builds a factual digest of the project: open tasks, Review queue,
recent failures, decisions and the next three steps. It also shows what changed since
the last visit and marks the digest as seen, so the next resume starts from the new
point.

The same data is available at `GET /handoff` and is injected into chat context.

### Changed outside Kova

The Files screen compares the project with the local index and shows a banner when
files were added, modified or deleted outside Kova. This is how changes made in
Godot, Unity, an IDE or a terminal become visible without a full rescan.

Press **Refresh index** to acknowledge the changes. The index is deterministic; it
uses file size and nanosecond modification time, ignores generated folders and never
moves or rewrites project files.

### Code graph

**Project → Architecture → Code graph** scans JS/TS files and shows:

- files and import edges;
- components with usage counts;
- duplicate component names;
- circular imports.

The same component list and cycles are injected into web agent prompts, so the agent
sees what already exists before creating a new component.

### Architecture rules

`.hub/architecture.json` declares layers and forbidden import edges:

```json
{
  "layers": {
    "app": ["src/app"],
    "features": ["src/features"],
    "shared": ["src/shared", "src/components"],
    "db": ["src/db", "prisma"]
  },
  "forbidden": [
    { "from": "shared", "to": "features", "reason": "shared must not depend on a feature" },
    { "from": "features", "to": "db", "reason": "use a repository, not the DB directly" }
  ],
  "public_api": {
    "src/features/auth": ["src/features/auth/index.ts"]
  },
  "ownership": {
    "src/features/auth": "team-auth",
    "src/db": "team-platform"
  },
  "ignore": ["**/*.test.*", "**/*.spec.*"]
}
```

Open **Project → Architecture**, paste or edit the JSON, save, and press
**Check imports**. Kova maps each changed file to a layer, follows the import graph and
reports every forbidden edge. The rules and current violations are also injected into
web agent prompts.

The rules are opt-in. If the file is absent, nothing is enforced. Violations are
shown in **Project → Architecture**, included in the agent prompt and added to the run Quality Gate and
Review.

### Project health

**Project → Checks → Project health** scans the project and returns a 0–100 score across six
categories:

| Category | What it checks |
| --- | --- |
| Structure | junk, duplicates, empty folders and files, naming, unmanaged assets. |
| Code | files, import edges, components, duplicate component names, cycles. |
| Tasks and runs | open tasks, Review queue, failed or interrupted runs. |
| Dependencies | manifests, lockfile, package counts; audit is marked as not run. |
| Tests | a configured test command or at least one test file. |
| Documentation | README and docs folder. |
| TODOs | TODO/FIXME/HACK count and the files with the most of them. |
| Performance | large assets, large code files and an optional performance command. |

The card also lists concrete next actions. It is deterministic: no AI guesses and
no network calls.

### Project profile

`.hub/project-profile.json` records the stack the project chose:

- project type: game, web, e-commerce, app, tool, library or other;
- a free-form stack map: framework, language, database, cms, payments, deploy;
- validation commands: lint, typecheck, test, build, smoke;
- enabled content packs;
- notes and constraints.

Edit it in **Project → Brief → Project profile**. Kova does not assume a stack. A profile
is a project decision and can change; record a significant change in the decision
log.

### Content packs

Packs are optional markdown knowledge: skills, task templates, workflow recipes and
checklists. They do not add code dependencies and can be disabled at any time.

Open **Project → Brief → Content packs** and enable what the project needs:

| Pack | Use it for |
| --- | --- |
| **Web Core** | Web architecture, TypeScript/React, testing and accessibility. |
| **Storefront** | Auth, account, catalog, cart, checkout, orders, admin and release. |
| **Security Review** | OWASP-oriented review for auth, data and payments. |
| **DevOps** | CI/CD, environments, backups, rollback, observability and incident runbook. |
| **Godot** | Godot 4 structure, scenes, signals and export. |
| **Unity (BETA)** | Unity conventions and a beta bridge checklist. |
| **Roblox** | Server authority, remotes, DataStore and anti-exploit. |
| **Blender Game Art** | Game-ready model and technical art pipelines. |
| **Definition of Done** | Checklists for code, UI, API, DB, auth, payments, docs, scenes and models. |
| **Module Planning** | Turn a feature request into an architecture and a task pool. |

Skills from enabled packs appear in **Skills** and in the chat skill picker. They are
read-only: enable or disable the pack to add or remove them.

**Tasks → From packs** creates one or several tasks from pack templates with criteria
and default boundaries already filled in. **Workflows → From packs** imports a pack recipe as a structured
workflow with steps. There are 22 recipes: auth, catalog, cart, checkout, payments,
orders, admin, security audit, deploy, migration, bugfix, refactor, Godot scene,
character, environment, UI/HUD, save, level, performance, export, Unity/Roblox
features and module planning.

Payload is one optional recipe inside the Storefront pack. It is a content and admin
layer, not a complete commerce backend. Cart, checkout, orders, payments, inventory
and discounts remain project code.

### Decision log

`.hub/decisions.md` is a single append-only file. Each entry has a date, title,
context, decision and consequences. The latest entries are injected into agent and
chat prompts, so a new session knows what was already agreed.

Use it for stack choices, module boundaries, payment providers, auth strategy and
other expensive-to-reverse decisions. It is intentionally simpler than a separate
Decision Mode: no blocking cards, no extra directory.

Record a decision in **Project → Decisions** or with `/decision` in chat. The
form asks for title, context, decision and consequences; the entry is appended to
`.hub/decisions.md`.

### Roles

The run profile has four built-in roles:

- **Architect** — requirements, module boundaries, decisions and task breakdown.
- **Developer** — implementation, tests and documentation.
- **Reviewer** — correctness, architecture, regressions and Definition of Done.
- **Security Reviewer** — auth, payments, data, secrets and dependencies.

The role is stored on the task and injected into the run prompt. Custom roles remain
available in **Agents**.

### Godot scenes

When a Godot project is open and `godot-core` is installed, open
**Packages → Godot Core → Scenes**. Kova parses every `.tscn` file and shows:

- scene path and format;
- node tree with types, scripts and instanced scenes;
- signal connections.

The same scene summary is added to the agent prompt for Godot tasks. The Godot editor
remains the source of truth; Kova reads scenes and proposes changes through tasks and
Review.

### Unity beta

The Unity bridge is marked **BETA** in Packages and in the engine status. It is
**read-only**: it installs `Assets/Kova/Editor/KovaBridge.cs` and can return project
info, a scene tree and a prefab tree through Unity batchmode. Quality Gate also flags
an asset without a `.meta` file and a `.meta` whose asset was deleted.

The Unity bridge may behave incorrectly. Always:

1. Create a snapshot before applying changes.
2. Verify scenes and prefabs in the Unity editor.
3. Keep file import and batch commands as the fallback.
4. Check Doctor for the "Unity bridge (BETA)" entry.

The bridge never writes scenes or prefabs. Those changes still go through tasks and
Review. Beta failures are not a reason to skip Review; they are a reason to check the
result more carefully.

Unreal support is hidden from the 0.6.0 product UI: engine pickers, the package
catalog, content packs, skills, editor extensions and MCP presets do not show it. The
code and the read-only beta bridge remain for a future release.

<p align="center">
  <sub>Kova is watching the diff. You are still the one who ships it.</sub>
</p>
