import { useEffect, useId, useRef, useState } from "react";
import {
  groupTasksByRef,
  layoutTaskDag,
  words,
  type Locale,
  type Task,
} from "@civic/contracts";

type Props = {
  tasks: Task[];
  lang: Locale;
  selectedId?: string;
  onSelect: (taskId: string) => void;
  isSenior: (dept: string) => boolean;
};

function localizedStatus(task: Task, t: ReturnType<typeof words>) {
  if (task.frozen) return t("Frozen", "स्थगित", "स्थगित");
  switch (task.status) {
    case "done":
      return t("done", "पूर्ण", "पूर्ण");
    case "dismissed":
      return t("dismissed", "वगळले", "हटाया गया");
    case "in_progress":
      return t("in progress", "सुरू", "जारी");
    case "ready":
      return t("ready", "तयार", "तैयार");
    case "blocked":
      return t("blocked", "अडकलेले", "रुका हुआ");
    case "proposed":
      return t("proposed", "प्रस्तावित", "प्रस्तावित");
    default:
      return task.status.replaceAll("_", " ");
  }
}

export function TaskDag({
  tasks,
  lang,
  selectedId,
  onSelect,
  isSenior,
}: Props) {
  const t = words(lang);
  const baseId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [hoveredId, setHoveredId] = useState("");
  const [pinnedId, setPinnedId] = useState("");
  const activeId = pinnedId || hoveredId;
  const groups = groupTasksByRef(tasks);

  useEffect(() => {
    if (!activeId) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setPinnedId("");
        setHoveredId("");
      }
    }
    function onPointer(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) {
        setPinnedId("");
        setHoveredId("");
      }
    }
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [activeId]);

  useEffect(() => {
    if (activeId && !tasks.some((x) => x.id === activeId)) {
      setPinnedId("");
      setHoveredId("");
    }
  }, [activeId, tasks]);

  function activateNode(task: Task) {
    setPinnedId((cur) => (cur === task.id ? "" : task.id));
    onSelect(task.id);
    const card = document.querySelector(`[data-task-id="${task.id}"]`);
    if (card instanceof HTMLElement) {
      card.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  return (
    <div className="taskDag" ref={rootRef}>
      {groups.map((group) => {
        const layout = layoutTaskDag(group.tasks);
        const byName = new Map(layout.nodes.map((n) => [n.task.name, n]));
        const hasFrozen = group.tasks.some((x) => x.frozen);
        const activeNode = layout.nodes.find((n) => n.task.id === activeId);
        const tooltipId = `${baseId}-${group.ref}-tip`;
        const arrowId = `${baseId}-${group.ref}`.replace(/[^a-zA-Z0-9_-]/g, "");
        return (
          <div className="taskDagGroup" key={group.ref}>
            <div className="taskDagHead">
              <strong className="taskDagRef">{group.ref}</strong>
              <small>
                {group.tasks.length}{" "}
                {t(group.tasks.length === 1 ? "task" : "tasks", "कामे", "कार्य")}
              </small>
              {hasFrozen && (
                <span className="taskDagFrozenPill">
                  ⚠ {t("Frozen", "स्थगित", "स्थगित")}
                </span>
              )}
            </div>
            <div className="taskDagCanvas">
              <div
                className="taskDagStage"
                style={{
                  width: layout.viewBox.width,
                  height: layout.viewBox.height,
                }}
              >
                <svg
                  className="taskDagEdges"
                  width={layout.viewBox.width}
                  height={layout.viewBox.height}
                  viewBox={`0 0 ${layout.viewBox.width} ${layout.viewBox.height}`}
                  aria-hidden="true"
                >
                  <defs>
                    <marker
                      id={`${arrowId}-active`}
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 0 L 10 5 L 0 10 z" fill="#0f766e" />
                    </marker>
                    <marker
                      id={`${arrowId}-blocked`}
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
                    </marker>
                  </defs>
                  {layout.edges.map((edge) => {
                    const from = byName.get(edge.from);
                    const to = byName.get(edge.to);
                    if (!from || !to) return null;
                    const x1 = from.x + from.width;
                    const y1 = from.y + from.height / 2;
                    const x2 = to.x - 2;
                    const y2 = to.y + to.height / 2;
                    const mid = Math.max(24, (x2 - x1) / 2);
                    const d = `M ${x1} ${y1} C ${x1 + mid} ${y1}, ${x2 - mid} ${y2}, ${x2} ${y2}`;
                    return (
                      <path
                        key={edge.id}
                        d={d}
                        className={
                          "taskDagEdge" +
                          (edge.active
                            ? " active"
                            : edge.blocked
                              ? " blocked"
                              : "")
                        }
                        markerEnd={`url(#${arrowId}-${edge.active ? "active" : "blocked"})`}
                      />
                    );
                  })}
                </svg>
                {layout.nodes.map((node) => {
                  const { task, tone } = node;
                  const statusText = localizedStatus(task, t);
                  const stateKey = task.frozen
                    ? "frozen"
                    : task.status.replaceAll(/[^a-z_]/g, "");
                  const isSelected = selectedId === task.id;
                  const isTipOpen = activeId === task.id;
                  return (
                    <button
                      type="button"
                      key={task.id}
                      className={
                        `dagNode dagTone-${stateKey}` +
                        (isSelected ? " selected" : "") +
                        (task.frozen ? " frozen" : "")
                      }
                      style={{
                        left: node.x,
                        top: node.y,
                        width: node.width,
                        height: node.height,
                      }}
                      aria-label={`${task.name} · ${task.dept} · ${statusText}`}
                      aria-describedby={isTipOpen ? tooltipId : undefined}
                      aria-pressed={isSelected}
                      onMouseEnter={() => setHoveredId(task.id)}
                      onMouseLeave={() =>
                        setHoveredId((cur) => (cur === task.id ? "" : cur))
                      }
                      onFocus={() => setHoveredId(task.id)}
                      onBlur={(e) => {
                        if (
                          !rootRef.current?.contains(
                            e.relatedTarget as Node | null,
                          )
                        ) {
                          setHoveredId((cur) => (cur === task.id ? "" : cur));
                        }
                      }}
                      onClick={() => activateNode(task)}
                    >
                      <span className="dagNodeTop">
                        <span className="dagNodeName">{task.name}</span>
                        <span className="dagNodeBadges">
                          {task.frozen && (
                            <span
                              className="dagLoopBadge"
                              aria-label={t(
                                "Loop detected",
                                "लूप आढळला",
                                "लूप मिला",
                              )}
                            >
                              ↻
                            </span>
                          )}
                          <span className="dagNodeSymbol" aria-hidden="true">
                            {tone.symbol}
                          </span>
                        </span>
                      </span>
                      <span className="dagNodeMeta">
                        <span>{task.dept}</span>
                        <span>{statusText}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            {activeNode && (
              <div
                id={tooltipId}
                role="tooltip"
                className="dagTooltip"
                style={{
                  left: `clamp(8px, ${activeNode.x}px, calc(100% - 288px))`,
                  top: `clamp(38px, ${activeNode.y + activeNode.height + 46}px, calc(100% - 16px))`,
                }}
              >
                <div className="dagTooltipTitle">
                  <strong>
                    {activeNode.task.name} · {activeNode.task.dept} ·{" "}
                    {activeNode.task.frozen
                      ? "⚠ " + t("Frozen", "स्थगित", "स्थगित")
                      : localizedStatus(activeNode.task, t)}
                  </strong>
                </div>
                <div className="dagTooltipBody">
                  <small>
                    {t("Owner", "मालक", "स्वामी")}:{" "}
                    {activeNode.task.owner ?? activeNode.task.dept}
                  </small>
                  {activeNode.task.deadline && (
                    <small>
                      {t("Due", "मुदत", "नियत तिथि")}:{" "}
                      {new Date(activeNode.task.deadline).toLocaleString(
                        lang + "-IN",
                      )}
                    </small>
                  )}
                  <small>
                    {t("Dependency", "अवलंबन", "निर्भरता")}:{" "}
                    {activeNode.task.depends
                      ? (() => {
                          const { dependencies, depends } = activeNode.task;
                          return (
                            dependencies?.length ? dependencies : [depends]
                          )
                            .map((name) => {
                              const dep = group.tasks.find(
                                (x) => x.name === name,
                              );
                              return `← ${name}${dep ? ` (${localizedStatus(dep, t)})` : ""}`;
                            })
                            .join(" · ");
                        })()
                      : t(
                          "None — can start immediately",
                          "नाही — लगेच सुरू करता येईल",
                          "कोई नहीं — तुरंत शुरू किया जा सकता है",
                        )}
                  </small>
                  <div>
                    {t("Notified", "सूचना", "सूचना")} ·{" "}
                    {activeNode.task.notified_at
                      ? t("yes · in-app", "होय · अ‍ॅपमध्ये", "हाँ · ऐप में")
                      : activeNode.task.external_alert_queued
                        ? t("queued", "रांगेत", "कतार में")
                        : t("no", "नाही", "नहीं")}
                  </div>
                  {(activeNode.task.basis ||
                    activeNode.task.verification ||
                    activeNode.task.review_reason) && (
                    <small>
                      {[
                        activeNode.task.basis,
                        activeNode.task.verification,
                        activeNode.task.review_reason,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  )}
                  {!!activeNode.task.history.length && (
                    <div className="dagTooltipHistory">
                      {activeNode.task.history.slice(-3).map((h, i) => (
                        <small key={i}>
                          {h.from} → {h.to} · {h.reason}
                          {h.state_hash
                            ? ` · ${h.state_hash.slice(0, 10)}`
                            : ""}
                        </small>
                      ))}
                    </div>
                  )}
                  {activeNode.task.frozen &&
                    !isSenior(activeNode.task.dept) && (
                      <small className="dagTooltipWarn">
                        {t(
                          "Awaiting department head release",
                          "विभागप्रमुखांच्या मुक्ततेची प्रतीक्षा",
                          "विभाग प्रमुख की मुक्ति की प्रतीक्षा",
                        )}
                      </small>
                    )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
