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
};
