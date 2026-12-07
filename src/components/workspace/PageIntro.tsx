import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { workspaceView } from "../../lib/workspaceAppearance";
import { WorkspacePageArt } from "./WorkspaceArtwork";
export function PageIntro({
  eyebrow,
  title,
  description,
  icon,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  icon?: ReactNode;
  actions?: ReactNode;
}) {
  const location = useLocation();
  return (
    <header className="ws-page-intro">
      <WorkspacePageArt view={workspaceView(location.pathname)} />
      <div className="ws-page-intro-copy">
        <span className="ws-kicker">
          {icon}
          <span>{eyebrow}</span>
        </span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {actions && <div className="ws-page-intro-actions">{actions}</div>}
    </header>
  );
}
export function WorkflowSteps({
  steps,
  active = 0,
}: {
  steps: { title: string; description: string }[];
  active?: number;
}) {
  return (
    <ol className="ws-workflow" aria-label="How this works">
      {steps.map((step, i) => (
        <li
          key={step.title}
          className={i === active ? "current" : i < active ? "complete" : ""}
          aria-current={i === active ? "step" : undefined}
        >
          <span className="ws-workflow-number">
            {String(i + 1).padStart(2, "0")}
          </span>
          <div>
            <strong>{step.title}</strong>
            <span>{step.description}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}
