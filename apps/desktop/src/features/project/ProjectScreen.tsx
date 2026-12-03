import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  FolderKanban,
  GitBranch,
  ListChecks,
  Palette,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import ProjectProfileCard from "../settings/ProjectProfileCard";
import PacksCard from "../settings/PacksCard";
import ProjectHealthCard from "../settings/ProjectHealthCard";
import DependenciesCard from "../settings/DependenciesCard";
import QualityGateCard from "../settings/QualityGateCard";
import ArchitectureCard from "../settings/ArchitectureCard";
import CodeGraphCard from "../settings/CodeGraphCard";
import DecisionsCard from "../settings/DecisionsCard";
import StyleBibleCard from "../settings/StyleBibleCard";
import ProjectSetupCard from "./ProjectSetupCard";
import ProjectBriefCard from "./ProjectBriefCard";
import ProjectFeatureMapCard from "./ProjectFeatureMapCard";
import { t } from "../../lib/i18n";

type TabId = "overview" | "features" | "quality" | "architecture" | "decisions" | "style";

const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: "overview", label: "Бриф", icon: FolderKanban },
  { id: "features", label: "Фичи", icon: ListChecks },
  { id: "quality", label: "Проверки", icon: ShieldCheck },
  { id: "architecture", label: "Архитектура", icon: GitBranch },
  { id: "decisions", label: "Решения", icon: ScrollText },
  { id: "style", label: "Стиль", icon: Palette },
];

type Props = {
  onStartGrill: () => void;
};

export default function ProjectScreen({ onStartGrill }: Props) {
  const [active, setActive] = useState<TabId>("overview");

  return (
    <section className="kh-project">
      <header className="kh-project-head">
        <span className="kh-eyebrow">
          <FolderKanban size={13} />
          {t("ИНСТРУМЕНТЫ ПРОЕКТА")}
        </span>
        <h1>{t("Проект")}</h1>
        <p>
          {t(
            "Профиль, качество, архитектура и решения. Всё, что относится к этому проекту, а не к самой Kova.",
          )}
        </p>
      </header>

      <div className="kh-project-tabs" role="tablist" aria-label={t("Разделы проекта")}>
        {TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active === tab.id}
              className={active === tab.id ? "is-active" : ""}
              onClick={() => setActive(tab.id)}
            >
              <Icon size={14} />
              {t(tab.label)}
            </button>
          );
        })}
      </div>

      <div className="settings-grid kh-project-grid">
        {active === "overview" ? (
          <>
            <ProjectSetupCard onStartGrill={onStartGrill} />
            <ProjectBriefCard />
            <ProjectProfileCard />
            <PacksCard />
          </>
        ) : null}
        {active === "features" ? <ProjectFeatureMapCard /> : null}
        {active === "quality" ? (
          <>
            <QualityGateCard />
            <ProjectHealthCard />
            <DependenciesCard />
          </>
        ) : null}
        {active === "architecture" ? (
          <>
            <ArchitectureCard />
            <CodeGraphCard />
          </>
        ) : null}
        {active === "decisions" ? <DecisionsCard /> : null}
        {active === "style" ? <StyleBibleCard /> : null}
      </div>
    </section>
  );
}
