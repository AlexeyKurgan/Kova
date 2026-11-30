import {
  Box,
  Code2,
  FileText,
  Film,
  Image as ImageIcon,
  Map,
  PenTool,
  Sparkles,
  Upload,
} from "lucide-react";
import type { TaskType } from "../lib/types";

const ICONS = {
  model: Box,
  animation: Film,
  effect: Sparkles,
  texture: ImageIcon,
  code: Code2,
  level: Map,
  export: Upload,
  design: PenTool,
  document: FileText,
} satisfies Record<TaskType, typeof Box>;

export default function TaskTypeIcon({
  type,
  size = 14,
}: {
  type: TaskType;
  size?: number;
}) {
  const Icon = ICONS[type] ?? FileText;
  return <Icon size={size} className={`kh-type-icon is-${type}`} />;
}
