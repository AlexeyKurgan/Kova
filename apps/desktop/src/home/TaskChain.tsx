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
import { Bot, GitBranch, LayoutGrid, Maximize2 } from "lucide-react";
import { TASK_STATUS_LABELS } from "../lib/labels";
import type { Task, TaskType } from "../lib/types";
import TaskTypeIcon from "./TaskTypeIcon";
import { taskModule } from "../lib/taskMeta";
import { t } from "../lib/i18n";

type ChainData = {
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

const nodeTypes = { task: TaskChainNode };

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

export default function TaskChain({ tasks, agents = {}, projectId, onOpenTask }: Props) {
  const flowRef = useRef<ReactFlowInstance | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>(
    () => loadPositions(projectId),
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
    const levels = new Map<number, Task[]>();
    for (const task of tasks) {
      const depth = depths.get(task.id) ?? 0;
      const row = levels.get(depth) ?? [];
      row.push(task);
      levels.set(depth, row);
    }
    const rows: Node[] = [];
    for (const [depth, level] of [...levels.entries()].sort((a, b) => a[0] - b[0])) {
      level
        .sort((left, right) => left.title.localeCompare(right.title))
        .forEach((task, index) => {
          const done =
            task.status === "done" || task.status === "review" || task.status === "archived";
          const total = task.criteria.length;
          const closed = task.criteria.filter((criterion) => criterion.done).length;
          rows.push({
            id: task.id,
            type: "task",
            draggable: true,
            position: positions[task.id] ?? { x: depth * 320, y: index * 158 },
            data: {
              title: task.title,
              status: task.status,
              type: task.type,
              module: taskModule(task),
              agent: task.assigned_agent || agents[task.id] || task.role_id || "",
              progress: total ? `${closed}/${total} критериев` : t("без критериев"),
              taskId: task.id,
              done,
              artifact: task.artifacts[task.artifacts.length - 1]?.path ?? "",
            } satisfies ChainData,
          });
        });
    }
    return rows;
  }, [tasks, positions, agents]);

  useEffect(() => {
    setNodes(computed);
  }, [computed, setNodes]);

  const edges = useMemo<Edge[]>(() => {
    const known = new Set(tasks.map((task) => task.id));
    return tasks
      .filter((task) => task.parent_task_id && known.has(task.parent_task_id))
      .map((task) => ({
        id: `${task.parent_task_id}-${task.id}`,
        source: task.parent_task_id,
        target: task.id,
        type: "smoothstep",
        markerEnd: { type: MarkerType.ArrowClosed },
        style: { strokeWidth: 1.6 },
      }));
  }, [tasks]);

  const persist = (next: Record<string, { x: number; y: number }>) => {
    setPositions(next);
    try {
      window.localStorage.setItem(layoutKey(projectId), JSON.stringify(next));
    } catch {
      // layout persistence is best-effort
    }
  };

  const autoLayout = () => {
    persist({});
    // Rebuild with the default tree coordinates, keeping sibling order.
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const depth = (task: Task, seen = new Set<string>()): number => {
      const parent = task.parent_task_id ? byId.get(task.parent_task_id) : undefined;
      if (!parent || seen.has(task.id)) return 0;
      seen.add(task.id);
      return depth(parent, seen) + 1;
    };
    const counters = new Map<number, number>();
    const laid = computed.map((node) => {
      const task = byId.get(node.id);
      const level = task ? depth(task) : 0;
      const index = counters.get(level) ?? 0;
      counters.set(level, index + 1);
      return { ...node, position: { x: level * 320, y: index * 158 } };
    });
    setNodes(laid);
    window.setTimeout(() => void flowRef.current?.fitView({ padding: 0.18, duration: 300 }), 40);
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
          onNodeClick={(_, node) => onOpenTask((node.data as ChainData).taskId)}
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
        <span>{t("Клик по узлу открывает задачу")}</span>
      </div>
    </div>
  );
}
