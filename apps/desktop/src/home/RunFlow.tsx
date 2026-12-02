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
  Brain,
  CheckCircle2,
  FileText,
  LayoutGrid,
  Loader2,
  Maximize2,
  Play,
  Terminal,
  Wrench,
  XCircle,
} from "lucide-react";
import type { AiRun, ChatActivity } from "../lib/types";
import { friendlyRunError } from "./runLog";
import { t } from "../lib/i18n";

type FlowData = {
  label: string;
  detail: string;
  status: "running" | "done" | "error";
  kind: "start" | "thought" | "tool" | "final";
  output?: string;
};

const KIND_LABELS: Record<string, string> = {
  Thought: "Шаг модели",
  "Read file": "Чтение",
  Read: "Чтение",
  Explored: "Поиск",
  Grep: "Поиск",
  Glob: "Поиск файлов",
  List: "Список",
  "Ran command": "Команда",
  Shell: "Команда",
  "Edited file": "Правка",
  Edit: "Правка",
  Write: "Запись",
  Fetched: "Запрос",
  Webfetch: "Запрос",
  Tool: "Действие",
};

function iconFor(kind: FlowData["kind"], label: string) {
  if (kind === "start") return <Play size={14} />;
  if (kind === "final") return <CheckCircle2 size={14} />;
  if (kind === "thought") return <Brain size={14} />;
  if (label.includes(t("Команда")) || label.includes("Shell")) return <Terminal size={14} />;
  if (label.includes(t("Чтение")) || label.includes(t("Правка")) || label.includes(t("Запись"))) {
    return <FileText size={14} />;
  }
  return <Wrench size={14} />;
}

function ActivityNode({ data }: NodeProps) {
  const value = data as FlowData;
  return (
    <div className={`kh-flow-node is-${value.status}`}>
      <Handle type="target" position={Position.Top} />
      <span className="kh-flow-node-icon">
        {value.status === "running" ? (
          <Loader2 size={14} className="kh-spin" />
        ) : value.status === "error" ? (
          <XCircle size={14} />
        ) : (
          iconFor(value.kind, value.label)
        )}
      </span>
      <span className="kh-flow-node-copy">
        <b>{value.label}</b>
        {value.detail ? <small title={value.detail}>{value.detail}</small> : null}
      </span>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const nodeTypes = { activity: ActivityNode };

function activityLabel(item: ChatActivity): string {
  if (item.kind === "thought") return t("Шаг модели");
  return t(KIND_LABELS[item.label] ?? item.label ?? "Действие");
}

function activityDetail(item: ChatActivity): string {
  const value = (item.detail || item.output || "").replace(/\s+/g, " ").trim();
  return value.length > 180 ? `${value.slice(0, 177)}…` : value;
}

function snakePosition(index: number, columns: number): { x: number; y: number } {
  const row = Math.floor(index / columns);
  const offset = index % columns;
  const column = row % 2 === 0 ? offset : columns - 1 - offset;
  return { x: column * 298, y: row * 118 };
}

type Props = {
  run: AiRun | null;
  running: boolean;
  large?: boolean;
};

export default function RunFlow({ run, running, large = false }: Props) {
  const [selectedId, setSelectedId] = useState("");
  const flowRef = useRef<ReactFlowInstance | null>(null);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const activity = run?.activity ?? [];
  const finalStatus: FlowData["status"] =
    run?.status === "failed" || run?.status === "cancelled" || run?.status === "interrupted"
      ? "error"
      : "done";

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const columns = useMemo(() => {
    if (large) {
      if (viewportWidth >= 1300) return 5;
      if (viewportWidth >= 950) return 4;
      return 3;
    }
    if (viewportWidth >= 1200) return 3;
    if (viewportWidth >= 760) return 2;
    return 2;
  }, [large, viewportWidth]);

  const computed = useMemo<Node[]>(() => {
    const rows: Node[] = [];
    const push = (
      id: string,
      kind: FlowData["kind"],
      label: string,
      detail: string,
      status: FlowData["status"],
      output?: string,
    ) => {
      rows.push({
        id,
        type: "activity",
        draggable: true,
        position: snakePosition(rows.length, columns),
        data: { label, detail, status, kind, output } satisfies FlowData,
      });
    };
    push(
      "start",
      "start",
      t("Запуск"),
      run
        ? `${run.provider_name || run.provider_id}${run.model ? ` · ${run.model.split("/").pop()}` : ""}`
        : t("Запусков ещё не было"),
      run ? "done" : "running",
    );
    activity.slice(-14).forEach((item, index) => {
      push(
        item.id || `activity-${index}`,
        item.kind === "thought" ? "thought" : "tool",
        activityLabel(item),
        activityDetail(item),
        item.status,
        item.output,
      );
    });
    if (run && !running) {
      push(
        "final",
        "final",
        finalStatus === "error" ? t("Завершилось ошибкой") : t("Завершено"),
        friendlyRunError(run.error, run.output) ||
          (run.changes_total ? `${run.changes_total} файлов изменено` : t("Без изменений файлов")),
        finalStatus,
      );
    } else if (run && running && activity.length === 0) {
      push("waiting", "thought", t("Ожидаю первый шаг…"), t("Провайдер обрабатывает задачу"), "running");
    }
    return rows;
  }, [activity, finalStatus, run, running, columns]);

  useEffect(() => {
    setNodes((current) => {
      const previous = new Map(current.map((node) => [node.id, node.position]));
      return computed.map((node) =>
        previous.has(node.id) ? { ...node, position: previous.get(node.id) as { x: number; y: number } } : node,
      );
    });
  }, [computed, setNodes]);

  const edges = useMemo<Edge[]>(
    () =>
      computed.slice(1).map((node, index) => ({
        id: `edge-${computed[index].id}-${node.id}`,
        source: computed[index].id,
        target: node.id,
        type: "smoothstep",
        animated: running && index === computed.length - 2,
        markerEnd: { type: MarkerType.ArrowClosed },
        style: { strokeWidth: 1.4 },
      })),
    [computed, running],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void flowRef.current?.fitView({ padding: 0.12, duration: 220 });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [computed.length, large, columns]);

  const autoLayout = () => {
    setNodes(computed);
    window.setTimeout(
      () => void flowRef.current?.fitView({ padding: 0.12, duration: 260 }),
      40,
    );
  };

  const selected = nodes.find((node) => node.id === selectedId)?.data as FlowData | undefined;

  return (
    <div className={`kh-flow${large ? " is-large" : ""}`}>
      <div className="kh-flow-canvas">
        <div className="kh-flow-toolbar">
          <button type="button" onClick={autoLayout}>
            <LayoutGrid size={12} />
            
            {t("Змейка")}
          </button>
          <button
            type="button"
            onClick={() => void flowRef.current?.fitView({ padding: 0.12, duration: 220 })}
          >
            <Maximize2 size={12} />
            
            {t("Вписать")}
          </button>
        </div>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          minZoom={0.22}
          maxZoom={1.25}
          nodesDraggable
          nodesConnectable={false}
          elementsSelectable
          onNodeClick={(_, node) => setSelectedId(node.id)}
          onInit={(instance) => {
            flowRef.current = instance;
            window.setTimeout(
              () => void instance.fitView({ padding: 0.12, duration: 0 }),
              60,
            );
          }}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={18} size={1} color="var(--kh-border-strong)" />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
      {selected ? (
        <div className="kh-flow-detail">
          <b>{selected.label}</b>
          <span>{selected.detail || t("Без подробностей")}</span>
          {selected.output ? <pre>{selected.output}</pre> : null}
        </div>
      ) : null}
    </div>
  );
}
