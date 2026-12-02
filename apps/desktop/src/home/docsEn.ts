export type DocsTranslation = {
  title: string;
  summary: string;
  steps: string[];
};

export const DOCS_EN: Record<string, DocsTranslation> = {
  home: {
    title: "Home",
    summary: "Entry point: quick questions to Kova, model selection, attachments and pinned tools.",
    steps: [
      "Describe a task or question in “What are we building today?”.",
      "Choose provider, model and effort next to the send button.",
      "Attach files or paste a screenshot with Ctrl+V.",
      "Customize your tool set with “Customize menu”.",
    ],
  },
  install: {
    title: "Installation and updates",
    summary: "Installer, in-place updates, project safety and the Windows warning.",
    steps: [
      "Download the installer from GitHub Releases and compare SHA256 with the release manifest.",
      "The installer is unsigned: Windows SmartScreen may warn. This is expected.",
      "Kova itself does not need Node.js, Python or project packages — its core is bundled.",
      "Updates install over the previous version; projects, .hub and settings stay in place.",
      "Create a snapshot or backup before a major update.",
      "Uninstalling Kova does not delete project folders.",
    ],
  },
  "first-project": {
    title: "First project",
    summary: "Create a project, open a ZIP or git clone, check readiness and take the first step.",
    steps: [
      "On Home, choose “Create project” or “Open folder”.",
      "You can open an unpacked ZIP or a folder created by git clone.",
      "Kova creates the .hub folder and does not change project files until you run a task.",
      "Check the “Project readiness” card: stack, tools and dependencies.",
      "Install missing tools and run dependency commands in a terminal.",
      "Create a task or ask a question in chat. Take a snapshot before changes.",
    ],
  },
  chat: {
    title: "Chat with Kova",
    summary: "Main project dialogue. Kova sees project memory, tasks, assets and selected skills.",
    steps: [
      "Create a new chat or continue the last one.",
      "Change provider, model and effort in the composer.",
      "The first request to an external provider asks for data-sharing consent.",
      "Watch the timer and streaming answer. On 503, switch the model.",
      "“Limits” shows local token usage and provider limits.",
      "If you leave the screen, Kova sends a notification when the answer is ready.",
      "Add task context with “Whole project”.",
      "Chat history is available in the right panel and in Sessions.",
    ],
  },
  attachments: {
    title: "Attachments and screenshots",
    summary: "Up to 20 files per message: code, documents, images, video and archives.",
    steps: [
      "Click the paperclip or paste a file/screenshot with Ctrl+V.",
      "Large pasted text becomes a file attachment automatically.",
      "Click a card to read the file before sending.",
      "Limits: 12 MB per file and 60 MB per message.",
    ],
  },
  voice: {
    title: "Voice input",
    summary: "Dictate messages in Russian or English with WebView2 speech recognition.",
    steps: [
      "Click the microphone on Home or in chat.",
      "Allow microphone access on first use.",
      "Speak — recognized text appears in the input.",
      "Click again to stop recording.",
    ],
  },
  readiness: {
    title: "Project readiness",
    summary:
      "Stack, tools and dependency check: what is present, what is missing and which commands to run.",
    steps: [
      "Open a project — Kova detects the stack from package.json, project.godot, .uproject, ProjectSettings and other markers.",
      "Home shows a “Project readiness” card: green — ready, yellow — dependencies needed, red — tools missing.",
      "Click the card to see tool paths, versions and install links.",
      "Copy dependency commands into a terminal. Kova does not install them automatically.",
      "Kova works right after installation — Node.js, Python and packages are only needed by the project.",
    ],
  },
  cli: {
    title: "CLI providers",
    summary:
      "OpenCode, Codex, Claude Code and other agent programs: install, sign-in, PATH and checks.",
    steps: [
      "Install the CLI separately: the install command is shown on the provider card in Agents.",
      "Run the sign-in command, for example “opencode auth login” or “codex login”.",
      "Restart Kova completely: PATH is read at startup; Refresh does not reload it.",
      "Click “Check” on the card to see path, version and availability.",
      "A CLI agent reads project files itself, so it fits code work better than API chat.",
    ],
  },
  api: {
    title: "API providers and limits",
    summary:
      "Keys for Google, OpenAI, Anthropic, OpenRouter, DeepSeek and local models; limits, 503 and 400.",
    steps: [
      "Open “Agents → Add → Connect with API key” and choose a provider.",
      "Paste the key: it is stored locally and never shown again.",
      "Choose a model and optionally set a token limit per run.",
      "The “Limits” button in chat shows local usage and provider data.",
      "503 means external overload. Wait or switch model/provider.",
      "400 about system instructions: Kova retries without the system instruction when the provider does not support it.",
      "Local models: Ollama or LM Studio on localhost, no key required.",
    ],
  },
  agents: {
    title: "Agents",
    summary: "Providers, models, effort, CLI commands, API keys and budgets.",
    steps: [
      "Check installed providers.",
      "Choose the main model and default effort.",
      "Configure the CLI command and arguments.",
      "For an API model, add a key and model via “Add → Connect with API key”.",
    ],
  },
  integrations: {
    title: "AI models and MCP",
    summary:
      "The model thinks, MCP gives it tools. How to connect Google, OpenAI, CLI, a local model and not confuse them.",
    steps: [
      "Ready service (Google, OpenAI, Claude, OpenRouter, DeepSeek): Agents → Add → Connect with API key → choose provider → paste key.",
      "Provider not in the catalog: Agents → Add → Custom API model. Set endpoint, API format, model and key.",
      "AI already installed as a program: Agents → Add → Installed CLI (OpenCode, Codex, Claude Code, Gemini CLI).",
      "Local model without cloud: Agents → Add → Local model (Ollama or LM Studio, no key).",
      "MCP is tools, not a model: Agents → Add → MCP tools. Browser, Git, files, database.",
      "Not sure? Click “Help me choose” in the Add menu — Kova shows four clear options.",
    ],
  },
  skills: {
    title: "Skills",
    summary: "Instructions for AI about Blender, code, Roblox and other engines.",
    steps: [
      "Find a skill by category or search.",
      "Open the card and read the instructions.",
      "Create or import your own skill.",
      "Select skills in a task — the rest do not consume context.",
    ],
  },
  packages: {
    title: "Packages",
    summary: "Engines, tools, task templates, checks and project extensions.",
    steps: [
      "Open installed or available packages.",
      "Enable the required engine package.",
      "Review permissions before installing.",
      "Update and disable packages without deleting data.",
    ],
  },
  editor: {
    title: "Editor",
    summary:
      "Kova Editor with tasks and chat: the project opens immediately, extensions install from the UI.",
    steps: [
      "Install Kova Editor and open the project.",
      "Choose extensions or a ready-made set.",
      "Use file and line context in chat.",
      "Update the editor from the same screen.",
    ],
  },
  doctor: {
    title: "Doctor",
    summary: "Environment, project structure, security, Git, Blender and port checks.",
    steps: [
      "Open Doctor and review the issues.",
      "Click “Fix” for automatic repairs.",
      "Export diagnostics as JSON.",
      "Run the check again to see the current state.",
    ],
  },
  diary: {
    title: "Diary",
    summary: "Project history by day: tasks, assets, Review and snapshots.",
    steps: [
      "Choose a range of 7, 14 or 30 days.",
      "View the activity chart and summary.",
      "Open a specific day in the calendar.",
      "Review events and stage results.",
    ],
  },
  faq: {
    title: "FAQ",
    summary:
      "Why CLI reads files, where data lives, how to back up and why the installer is unsigned.",
    steps: [
      "Why does OpenCode read the folder? A CLI agent has read tools and explores the project itself. API chat only reads text context.",
      "Why doesn't Kova know the whole project? The prompt contains the project map, tasks, memory, recent messages and a few relevant documents. Precise file reading needs a CLI agent.",
      "Where is data? The project and .hub are in the project folder; settings are in %APPDATA%\\KovaHub.",
      "How to back up? Snapshots in Kova or project export to .kovaproj.",
      "Why is the installer unsigned? Code signing is deferred; compare SHA256 with the release.",
      "Why are there videos? They are silent screen recordings with RU/EN/UK subtitles.",
    ],
  },
  settings: {
    title: "Settings",
    summary: "Appearance, text size, chat, backups and Style Bible.",
    steps: [
      "Open settings with the gear icon in the header.",
      "Adjust text size and chat preferences.",
      "Check backups and sandbox.",
      "Style Bible defines the palette and asset budgets.",
    ],
  },

  tasks: {
    title: "Tasks",
    summary: "Task list with modules, chains, filters and Task Canvas.",
    steps: [
      "Create a task with a goal, criteria and constraints.",
      "Group tasks by module or direction.",
      "Open a task in Canvas to run and accept it.",
      "Related tasks are shown as an indented tree.",
    ],
  },
  canvas: {
    title: "Task Canvas",
    summary: "The task workspace: run profile, live progress, result, Review and the next task.",
    steps: [
      "Choose an agent, model, effort, time limit and token budget.",
      "Start the task and follow the agent steps.",
      "After completion, read the result first; technical steps are behind a button.",
      "Accept Review or create the next task in the chain.",
    ],
  },
  review: {
    title: "Review",
    summary: "Result queue: quality gates, comments, acceptance and rework.",
    steps: [
      "Open the Review queue or archive.",
      "Check the result and quality gates.",
      "Leave a comment or send the task back for rework.",
      "Accept the result; if gates fail, an explicit override is available.",
    ],
  },
  workflows: {
    title: "Workflows",
    summary: "Repeatable task scenarios: steps, roles, skills and engine templates.",
    steps: [
      "Choose a ready workflow or create your own.",
      "Configure steps, agent and criteria.",
      "Run the workflow and get a chain of related tasks.",
      "Results go through the usual Review.",
    ],
  },
  night: {
    title: "Night Shift",
    summary: "Autonomous overnight task queue with a run limit and stop-on-error.",
    steps: [
      "Add tasks to the queue.",
      "Choose provider, start time and maximum tasks.",
      "Enable the shift and leave Kova open.",
      "In the morning, check the report and Review.",
    ],
  },
  files: {
    title: "Files",
    summary: "Project tree, code, Markdown, images and quick search.",
    steps: [
      "Open a file in the project tree.",
      "Markdown is rendered as a document; code is highlighted.",
      "Open files in an external editor when needed.",
      "The “Open in files” button is available in tasks and assets.",
    ],
  },
  memory: {
    title: "Project memory",
    summary: "Project Brief, modules, tasks, file index and Context Pack for agents.",
    steps: [
      "Review the brief and project directions.",
      "Check which files will be included in task context.",
      "Open related tasks and source artifacts.",
      "Recap builds a short project summary.",
    ],
  },
  assets: {
    title: "Assets",
    summary: "Models, textures, animations and audio with versions, previews and checks.",
    steps: [
      "Import files or drag them into the window.",
      "Open an asset: 3D preview, metrics, checks and versions.",
      "Link the asset to tasks.",
      "Run checks and activate the required version.",
    ],
  },
  snapshots: {
    title: "Snapshots",
    summary: "Project rollback points: create, compare, restore and clean up.",
    steps: [
      "Create a snapshot before a large edit.",
      "Open a snapshot and compare it with the current project.",
      "Restore the state with one click.",
      "Clean old snapshots while keeping the latest.",
    ],
  },
  safety: {
    title: "Safety",
    summary: "Run isolation, network restrictions and project backups.",
    steps: [
      "Choose direct, worktree or sandbox isolation.",
      "Enable local-only mode or egress guard when needed.",
      "Create snapshots and .kovaproj backups.",
      "A backup can be opened via Projects → Import.",
    ],
  },
  projects: {
    title: "Projects",
    summary: "All Kova projects: create, open, duplicate, covers and trash.",
    steps: [
      "Create a project or open an existing folder.",
      "Switch between projects in the list.",
      "Import and export .kovaproj.",
      "Deleted projects can be restored from trash.",
    ],
  },
  team: {
    title: "Team",
    summary: "Project bundles via a shared folder or Git, conflicts and apply rollback.",
    steps: [
      "Connect a space and enter your name.",
      "Publish bundles with a message.",
      "Review incoming changes and resolve conflicts.",
      "Apply a bundle or roll back the last apply.",
    ],
  },
  engines: {
    title: "Engines",
    summary: "Godot, Unity, Unreal, Roblox, Blender and Web: what to install and how Kova detects the stack.",
    steps: [
      "Godot: the project contains project.godot. Download Godot 4 and add godot.exe to PATH.",
      "Unity: the project contains ProjectSettings/ProjectVersion.txt. Install Unity Hub and the editor.",
      "Unreal: the project contains a .uproject. Install Epic Games Launcher and Unreal Engine.",
      "Roblox: the project contains default.project.json or .rbxlx. Install Roblox Studio, Rojo and the Rojo plugin.",
      "Blender: the project contains a .blend. Download Blender and set the path in Kova.",
      "Web: the project contains package.json. Install Node.js LTS and run npm install.",
      "Kova does not install engines or run installers — the user does that.",
    ],
  },
};
