import { useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useNodesState,
  type Edge,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Folder,
  GitBranch,
  LayoutGrid,
  Maximize2,
} from "lucide-react";
import { TASK_STATUS_LABELS } from "../lib/labels";
import type { Task, TaskType } from "../lib/types";
import TaskTypeIcon from "./TaskTypeIcon";
import { taskModule } from "../lib/taskMeta";
import { t, tp } from "../lib/i18n";

type ChainData = {
  kind: "task";
  title: string;
  status: string;
  type: TaskType;
  module: string;
  agent: string;
  progress: string;
  taskId: string;
  done: boolean;
  artifact: string;
};

type ModuleData = {
  kind: "module";
  module: string;
  count: number;
  done: number;
  expanded: boolean;
};

function TaskChainNode({ data }: NodeProps) {
  const value = data as ChainData;
  return (
    <div className={`kh-chain-node is-${value.status}`}>
      <Handle type="target" position={Position.Top} />
      <div className="kh-chain-node-head">
        <span className="kh-chain-node-icon">
          <TaskTypeIcon type={value.type} size={15} />
        </span>
        <span className="kh-chain-node-status">
          {TASK_STATUS_LABELS[value.status as keyof typeof TASK_STATUS_LABELS] ?? value.status}
        </span>
      </div>
      <b>{value.title}</b>
      <small>{value.progress}</small>
      {value.module || value.agent ? (
        <div className="kh-chain-node-meta">
          {value.module ? <span className="kh-chain-module">{value.module}</span> : null}
          {value.agent ? (
            <span className="kh-chain-agent" title={value.agent}>
              <Bot size={10} />
              {value.agent}
            </span>
          ) : null}
        </div>
      ) : null}
      {value.artifact ? <code>{value.artifact}</code> : null}
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

function ModuleChainNode({ data }: NodeProps) {
  const value = data as ModuleData;
  return (
    <div
      className={`kh-chain-folder${value.expanded ? " is-expanded" : ""}`}
      title={value.expanded ? t("Свернуть задачи") : t("Показать задачи")}
    >
      <Handle type="target" position={Position.Top} />
      <div className="kh-chain-folder-head">
        <span className="kh-chain-folder-icon">
          <Folder size={15} />
        </span>
        <div>
          <b>{value.module}</b>
          <small>
            {value.count}{" "}
            {tp(value.count, ["задача", "задачи", "задач"], "task", "tasks")} ·{" "}
            {value.done}/{value.count} {t("готово")}
          </small>
        </div>
        <span className="kh-chain-folder-toggle">
          {value.expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </span>
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const nodeTypes = { task: TaskChainNode, moduleNode: ModuleChainNode };

type Props = {
  tasks: Task[];
  agents?: Record<string, string>;
  projectId: string;
  onOpenTask: (taskId: string) => void;
};

function layoutKey(projectId: string): string {
  return `kova.taskChain.layout.${projectId || "default"}`;
}

function loadPositions(projectId: string): Record<string, { x: number; y: number }> {
  try {
    const raw = window.localStorage.getItem(layoutKey(projectId));
    const parsed = raw ? JSON.parse(raw) : {};
    return typeof parsed === "object" && parsed ? parsed : {};
  } catch {
    return {};
  }
}

function collapsedKey(projectId: string): string {
  return `kova.taskChain.collapsed.${projectId || "default"}`;
}

function loadCollapsed(projectId: string): string[] {
  try {
    const raw = window.localStorage.getItem(collapsedKey(projectId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export default function TaskChain({ tasks, agents = {}, projectId, onOpenTask }: Props) {
  const flowRef = useRef<ReactFlowInstance | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>(
    () => loadPositions(projectId),
  );
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set(loadCollapsed(projectId)),
  );

  const computed = useMemo<Node[]>(() => {
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const depths = new Map<string, number>();
    const resolve = (task: Task, trail: Set<string>): number => {
      if (depths.has(task.id)) return depths.get(task.id) as number;
      if (!task.parent_task_id || !byId.has(task.parent_task_id) || trail.has(task.id)) {
        depths.set(task.id, 0);
        return 0;
      }
      trail.add(task.id);
      const parent = byId.get(task.parent_task_id) as Task;
      const depth = resolve(parent, trail) + 1;
      depths.set(task.id, depth);
      trail.delete(task.id);
      return depth;
    };
    tasks.forEach((task) => resolve(task, new Set()));

    const isDone = (task: Task) =>
      task.status === "done" ||
      task.status === "review" ||
      task.status === "archived";
    const groups = new Map<string, Task[]>();
    for (const task of tasks) {
      const module = taskModule(task);
      if (!module) continue;
      groups.set(module, [...(groups.get(module) ?? []), task]);
    }
    const modules = [...groups.entries()].sort((left, right) =>
      left[0].localeCompare(right[0]),
    );

    const defaultPositions = new Map<string, { x: number; y: number }>();
    if (modules.length === 0) {
      const levels = new Map<number, Task[]>();
      for (const task of tasks) {
        const depth = depths.get(task.id) ?? 0;
        levels.set(depth, [...(levels.get(depth) ?? []), task]);
      }
      for (const [depth, level] of [...levels.entries()].sort(
        (a, b) => a[0] - b[0],
      )) {
        level
          .sort((left, right) => left.title.localeCompare(right.title))
          .forEach((task, index) =>
            defaultPositions.set(task.id, { x: depth * 320, y: index * 158 }),
          );
      }
    } else {
      modules.forEach(([, members], column) => {
        [...members]
          .sort(
            (left, right) =>
              (depths.get(left.id) ?? 0) - (depths.get(right.id) ?? 0) ||
              left.title.localeCompare(right.title),
          )
          .forEach((task, row) =>
            defaultPositions.set(task.id, { x: column * 320, y: row * 158 }),
          );
      });
      tasks
        .filter((task) => !taskModule(task))
        .sort(
          (left, right) =>
            (depths.get(left.id) ?? 0) - (depths.get(right.id) ?? 0) ||
            left.title.localeCompare(right.title),
        )
        .forEach((task, row) =>
          defaultPositions.set(task.id, {
            x: modules.length * 320,
            y: row * 158,
          }),
        );
    }

    const rows: Node[] = [];
    modules.forEach(([module, members], index) => {
      rows.push({
        id: `module:${module}`,
        type: "moduleNode",
        draggable: true,
        position: positions[`module:${module}`] ?? {
          x: index * 320,
          y: -130,
        },
        data: {
          kind: "module",
          module,
          count: members.length,
          done: members.filter(isDone).length,
          expanded: !collapsed.has(module),
        } satisfies ModuleData,
      });
    });

    const visible = tasks.filter((task) => {
      const module = taskModule(task);
      return !module || !collapsed.has(module);
    });
    for (const task of visible) {
      const total = task.criteria.length;
      const closed = task.criteria.filter((criterion) => criterion.done).length;
      rows.push({
        id: task.id,
        type: "task",
        draggable: true,
        position:
          positions[task.id] ??
          defaultPositions.get(task.id) ?? { x: 0, y: 0 },
        data: {
          kind: "task",
          title: task.title,
          status: task.status,
          type: task.type,
          module: taskModule(task),
          agent: task.assigned_agent || agents[task.id] || task.role_id || "",
          progress: total ? `${closed}/${total} критериев` : t("без критериев"),
          taskId: task.id,
          done: isDone(task),
          artifact: task.artifacts[task.artifacts.length - 1]?.path ?? "",
        } satisfies ChainData,
      });
    }
    return rows;
  }, [tasks, positions, agents, collapsed]);

  useEffect(() => {
    setNodes(computed);
  }, [computed, setNodes]);

  const edges = useMemo<Edge[]>(() => {
    const visible = tasks.filter((task) => {
      const module = taskModule(task);
      return !module || !collapsed.has(module);
    });
    const known = new Set(visible.map((task) => task.id));
    const rows: Edge[] = visible
      .filter((task) => task.parent_task_id && known.has(task.parent_task_id))
      .map((task) => ({
        id: `${task.parent_task_id}-${task.id}`,
        source: task.parent_task_id,
        target: task.id,
        type: "smoothstep",
        markerEnd: { type: MarkerType.ArrowClosed },
        style: { strokeWidth: 1.6 },
      }));
    for (const task of visible) {
      const module = taskModule(task);
      if (!module) continue;
      rows.push({
        id: `module:${module}:${task.id}`,
        source: `module:${module}`,
        target: task.id,
        type: "smoothstep",
        style: {
          stroke: "var(--kh-border-strong)",
          strokeWidth: 1,
          strokeDasharray: "4 4",
          opacity: 0.75,
        },
      });
    }
    return rows;
  }, [tasks, collapsed]);

  const persist = (next: Record<string, { x: number; y: number }>) => {
    setPositions(next);
    try {
      window.localStorage.setItem(layoutKey(projectId), JSON.stringify(next));
    } catch {
      // layout persistence is best-effort
    }
  };

  const toggleModule = (module: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(module)) next.delete(module);
      else next.add(module);
      try {
        window.localStorage.setItem(
          collapsedKey(projectId),
          JSON.stringify([...next]),
        );
      } catch {
        // collapse persistence is best-effort
      }
      return next;
    });
  };

  const autoLayout = () => {
    persist({});
    window.setTimeout(
      () => void flowRef.current?.fitView({ padding: 0.18, duration: 250 }),
      220,
    );
  };

  if (tasks.length === 0) {
    return (
      <div className="kh-chain-empty">
        <GitBranch size={24} />
        <b>{t("Цепочка пока пустая")}</b>
        <span>{t("Создай задачу — она станет первым узлом потока проекта.")}</span>
      </div>
    );
  }

  return (
    <div className="kh-chain">
      <div className="kh-chain-toolbar">
        <span>{t("Перетаскивай карточки, чтобы разложить поток")}</span>
        <div>
          <button type="button" onClick={autoLayout}>
            <LayoutGrid size={13} />
            
            {t("Авто-раскладка")}
          </button>
          <button
            type="button"
            onClick={() => void flowRef.current?.fitView({ padding: 0.18, duration: 250 })}
          >
            <Maximize2 size={13} />
            
            {t("Вписать")}
          </button>
        </div>
      </div>
      <div className="kh-chain-canvas">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStop={(_, node) =>
            persist({ ...positions, [node.id]: node.position })
          }
          onInit={(instance) => {
            flowRef.current = instance;
            window.setTimeout(
              () => void instance.fitView({ padding: 0.18, duration: 0 }),
              60,
            );
          }}
          minZoom={0.22}
          maxZoom={1.35}
          nodesDraggable
          nodesConnectable={false}
          elementsSelectable
          onNodeClick={(_, node) => {
            if (node.type === "moduleNode") {
              toggleModule((node.data as ModuleData).module);
              return;
            }
            onOpenTask((node.data as ChainData).taskId);
          }}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={20} size={1} color="var(--kh-border-strong)" />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
      <div className="kh-chain-legend">
        <span><i className="is-done" />  {t("Готово / Review")}</span>
        <span><i className="is-working" />  {t("В работе")}</span>
        <span><i className="is-draft" />  {t("Черновик / Блок")}</span>
        <span>{t("Клик по задаче открывает её, по папке — сворачивает список")}</span>
      </div>
    </div>
  );
}
