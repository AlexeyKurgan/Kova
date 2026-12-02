import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import DiaryScreen from "../features/diary/DiaryScreen";
import DoctorScreen from "../features/doctor/DoctorScreen";
import EditorScreen from "../features/editor/EditorScreen";
import NightShiftScreen from "../features/night/NightShiftScreen";
import PackagesScreen from "../features/packages/PackagesScreen";
import ProjectsScreen from "../features/projects/ProjectsScreen";
import SettingsScreen from "../features/settings/SettingsScreen";
import SkillsScreen from "../features/skills/SkillsScreen";
import {
  createProject,
  createSnapshot,
  deleteProjectCard,
  duplicateProjectCard,
  getDoctor,
  getRobloxStatus,
  listBlenderSkills,
  listProjects,
  listSnapshots,
  openDemoProject,
  openProjectCard,
  repairDoctor,
  setProjectCover,
  setProjectCoverPosition,
  updateProjectCard,
} from "../lib/coreClient";
import {
  DEFAULT_APP_PREFERENCES,
  applyAppPreferences,
  loadAppPreferences,
  saveAppPreferences,
  type AppPreferences,
} from "../lib/appPreferences";
import {
  DEFAULT_CHAT_PREFERENCES,
  applyChatPreferences,
  loadChatPreferences,
  saveChatPreferences,
  type ChatPreferences,
} from "../lib/chatPreferences";
import { readEditorStatus } from "../lib/editorStatus";
import type {
  CheckResult,
  CreateProjectInput,
  DuplicateProjectInput,
  Engine,
  ProjectCard,
  ProviderInfo,
  Skill,
  Snapshot,
  Task,
} from "../lib/types";
import { t } from "../lib/i18n";

function Frame({ children }: { children: ReactNode }) {
  return <div className="kh-classic-page">{children}</div>;
}

type TaskProps = {
  tasks: Task[];
  onOpenTask: (taskId: string) => void;
};

export function SkillsPage({ tasks }: TaskProps) {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setSkills(await listBlenderSkills());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось загрузить скиллы"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <Frame>
      <SkillsScreen
        skills={skills}
        tasks={tasks}
        loading={loading}
        loadError={error}
        onRetry={() => void refresh()}
        onChanged={() => void refresh()}
      />
    </Frame>
  );
}

export function PackagesPage({ initialQuery = "" }: { initialQuery?: string }) {
  return (
    <Frame>
      <PackagesScreen initialQuery={initialQuery} />
    </Frame>
  );
}

export function DiaryPage() {
  return (
    <Frame>
      <DiaryScreen />
    </Frame>
  );
}

export function EditorPage({ projectPath }: { projectPath: string }) {
  return (
    <Frame>
      <EditorScreen projectPath={projectPath} />
    </Frame>
  );
}

export function NightShiftPage({
  tasks,
  providers,
  onOpenTask,
  onChanged,
}: TaskProps & { providers: ProviderInfo[]; onChanged: () => void }) {
  return (
    <Frame>
      <NightShiftScreen
        tasks={tasks}
        providers={providers}
        onOpenTask={onOpenTask}
        onChanged={onChanged}
      />
    </Frame>
  );
}

export function DoctorPage() {
  const [checks, setChecks] = useState<CheckResult[]>([]);

  const refresh = useCallback(async () => {
    try {
      const [base, roblox, editor] = await Promise.all([
        getDoctor(),
        getRobloxStatus().catch(() => null),
        readEditorStatus(),
      ]);
      const now = new Date().toISOString();
      const extra: CheckResult[] = [];
      if (roblox) {
        const connected = roblox.connected;
        extra.push({
          id: "doctor-roblox",
          name: "Roblox Studio",
          display_name: "Roblox Studio",
          status: connected
            ? "passed"
            : roblox.plugin_installed || roblox.studio_installed
              ? "warning"
              : "warning",
          message: connected
            ? t("Плагин {version} подключён", { version: roblox.plugin_version || "Kova" })
            : roblox.plugin_installed
              ? t("Плагин установлен, но Studio не запущен")
              : t("Roblox Studio или плагин Kova не найдены"),
          details: {},
          created_at: now,
        });
      }
      if (editor) {
        extra.push({
          id: "doctor-editor",
          name: "Kova Editor",
          display_name: "Kova Editor",
          status: editor.running
            ? "passed"
            : editor.installed
              ? "warning"
              : "warning",
          message: editor.running
            ? t("Редактор запущен")
            : editor.installed
              ? t("Редактор установлен, но не запущен")
              : t("Редактор не установлен"),
          details: {},
          created_at: now,
        });
      }
      setChecks([...base, ...extra]);
    } catch {
      setChecks([]);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const exportChecks = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      checks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `kova-doctor-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const repair = async (): Promise<string[]> => {
    const result = await repairDoctor();
    await refresh();
    return result.actions;
  };

  return (
    <Frame>
      <DoctorScreen
        checks={checks}
        onRefresh={() => void refresh()}
        onExport={exportChecks}
        onRepair={repair}
      />
    </Frame>
  );
}

export function ProjectsPage({
  onOpened,
}: {
  onOpened: () => void;
}) {
  const [projects, setProjects] = useState<ProjectCard[]>([]);
  const [defaultParent, setDefaultParent] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listProjects();
      setProjects(data.projects);
      setDefaultParent(data.default_parent);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const fallbackProject = async () => {
    const data = await listProjects();
    if (data.projects.length > 0) {
      await openProjectCard(data.projects[0].id);
    } else {
      await openDemoProject();
    }
  };

  return (
    <Frame>
      <ProjectsScreen
        projects={projects}
        defaultParent={defaultParent}
        loading={loading}
        onRefresh={() => void refresh()}
        onOpen={async (projectId) => {
          await openProjectCard(projectId);
          await refresh();
          onOpened();
        }}
        onCreate={async (input: CreateProjectInput) => {
          await createProject(input);
          await refresh();
          onOpened();
        }}
        onUpdate={async (projectId, input: { name?: string; engine?: Engine }) => {
          await updateProjectCard(projectId, input);
          await refresh();
        }}
        onDuplicate={async (projectId, input: DuplicateProjectInput) => {
          await duplicateProjectCard(projectId, input);
          await refresh();
        }}
        onDelete={async (projectId, deleteFiles) => {
          const wasActive = projects.find((item) => item.id === projectId)?.active;
          await deleteProjectCard(projectId, deleteFiles);
          if (wasActive) {
            await fallbackProject();
            onOpened();
          }
          await refresh();
        }}
        onCover={async (projectId, path) => {
          await setProjectCover(projectId, path);
          await refresh();
        }}
        onCoverPosition={async (projectId, x, y) => {
          await setProjectCoverPosition(projectId, x, y);
          await refresh();
        }}
      />
    </Frame>
  );
}

type SettingsProps = {
  onChatPreferences: (value: ChatPreferences) => void;
  onOpenSnapshots: () => void;
  onOpenHelp: () => void;
};

export function SettingsPage({
  onChatPreferences,
  onOpenSnapshots,
  onOpenHelp,
}: SettingsProps) {
  const [preferences, setPreferences] = useState<ChatPreferences>(loadChatPreferences);
  const [appPreferences, setAppPreferences] = useState<AppPreferences>(loadAppPreferences);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);

  const refreshSnapshots = useCallback(async () => {
    try {
      setSnapshots(await listSnapshots());
    } catch {
      setSnapshots([]);
    }
  }, []);

  useEffect(() => {
    void refreshSnapshots();
  }, [refreshSnapshots]);

  const updateChat = (value: ChatPreferences) => {
    setPreferences(value);
    saveChatPreferences(value);
    applyChatPreferences(value);
    onChatPreferences(value);
  };

  const updateApp = (value: AppPreferences) => {
    const languageChanged = value.language !== appPreferences.language;
    setAppPreferences(value);
    saveAppPreferences(value);
    applyAppPreferences(value);
    if (languageChanged) {
      window.setTimeout(() => window.location.reload(), 80);
    }
  };

  return (
    <Frame>
      <SettingsScreen
        preferences={preferences}
        onPreferences={updateChat}
        appPreferences={appPreferences}
        onAppPreferences={updateApp}
        onReset={() => {
          updateChat(DEFAULT_CHAT_PREFERENCES);
          updateApp(DEFAULT_APP_PREFERENCES);
        }}
        onOnboarding={onOpenHelp}
        snapshots={snapshots}
        onCreateSnapshot={() => {
          void createSnapshot(t("Резервная копия из настроек")).then(refreshSnapshots);
        }}
        onOpenSnapshots={onOpenSnapshots}
      />
    </Frame>
  );
}
