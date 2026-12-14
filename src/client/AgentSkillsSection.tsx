/**
 * The Agent Skills settings page. Rendered inside the settings.section slot
 * ("设置" → Agent Skills tab).
 *
 * Layout (top to bottom):
 *   title + subtitle → search box → 来源 row (counts + collapse chevron)
 *   → actions row (+ 添加目录 / 重新扫描 / 收起) → directory cards
 *   → enabled-skills header with category counts → skill cards.
 *
 * Every toggle and scan calls back into the host through the agentSkills
 * remote; the host persists, invalidates the model catalog, and returns the
 * fresh view, so changes take effect on the next agent step without any
 * restart.
 *
 * @module dsh-agent-skills/client/AgentSkillsSection
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentSkillsView, DirView, PresetTakeoverStatus } from "../schemas.js";
import type { AgentSkillsApi } from "./typert-remote.js";
import type { TranslateNS } from "@deepseek-ai/dsh-client-ui-slots/client";

type T = TranslateNS<"agent-skills">;

const clamp = (value: string, max: number) => (value.length <= max ? value : value.slice(0, max - 1) + "…");
const TAKEOVER_RESTART_KEY = "dsh-agent-skills:takeover-restart";

interface PendingTakeoverRestart {
  boot: string;
  baselineEnabled: boolean;
}

function readPendingRestart(): PendingTakeoverRestart | undefined {
  try {
    const raw = window.sessionStorage.getItem(TAKEOVER_RESTART_KEY);
    if (raw === null) return undefined;
    const parsed = JSON.parse(raw) as Partial<PendingTakeoverRestart>;
    if (typeof parsed.boot === "string" && typeof parsed.baselineEnabled === "boolean") {
      return { boot: parsed.boot, baselineEnabled: parsed.baselineEnabled };
    }
  } catch {
    // Ignore unavailable storage and stale values from older plugin builds.
  }
  return undefined;
}

function writePendingRestart(pending: PendingTakeoverRestart | undefined): void {
  try {
    if (pending === undefined) window.sessionStorage.removeItem(TAKEOVER_RESTART_KEY);
    else window.sessionStorage.setItem(TAKEOVER_RESTART_KEY, JSON.stringify(pending));
  } catch {
    // Private browsing/storage policy must not block the actual operation.
  }
}

function Switch({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange(next: boolean): void; label: string }) {
  return (
    <label className="as-switch" title={label} aria-label={label}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span className="as-switch-track" />
    </label>
  );
}

/** One-line description with an expand control when the text overflows. */
function SkillDescription({ text, t }: { text: string; t: T }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const check = () => {
      // Once expanded, keep the control visible so the user can collapse it.
      // Re-measure after collapsing in the next effect pass.
      if (!expanded) setOverflow(element.scrollHeight > element.clientHeight + 1);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded, text]);
  if (text === "") return null;
  return (
    <div>
      <p ref={ref} className={expanded ? "as-skill-desc" : "as-skill-desc as-skill-desc-clamped"}>
        {text}
      </p>
      {overflow && (
        <button type="button" className="as-desc-toggle" onClick={() => setExpanded((prev) => !prev)}>
          {expanded ? t("collapse") : t("expand")}
        </button>
      )}
    </div>
  );
}

/** One directory card: dot + path + tag + switch; 有效技能 count + 查看技能. */
function DirCard({
  dir,
  skills,
  t,
  expanded,
  onToggleExpanded,
  onToggleEnabled,
  onRemove
}: {
  dir: DirView;
  skills: DirView["skills"];
  t: T;
  expanded: boolean;
  onToggleExpanded(): void;
  onToggleEnabled(next: boolean): void;
  onRemove(): void;
}) {
  return (
    <div className="as-dir-card">
      <div className="as-dir-row">
        <span className={dir.exists ? "as-dot" : "as-dot as-dot-missing"} />
        <span className="as-dir-path" title={dir.path}>
          {dir.path}
        </span>
        <div className="as-dir-actions">
          {dir.auto === true && <span className="as-tag as-tag-auto">{t("autoBadge")}</span>}
          <span className="as-tag">{dir.tag === "builtin" ? t("dirTagBuiltin") : t("dirTagUser")}</span>
          {dir.kind === "custom" && (
            <button type="button" className="as-btn as-btn-danger as-dir-remove" onClick={onRemove} title={t("removeDir")}>
              {t("removeDir")}
            </button>
          )}
          <Switch checked={dir.enabled} onChange={onToggleEnabled} label={dir.enabled ? t("enabled") : t("disabled")} />
        </div>
      </div>
      <div className="as-dir-sub">
        <span>
          {dir.exists ? t("validSkills", { n: dir.skillCount }) : t("dirMissing")}
          {!dir.exists && " · " + t("validSkills", { n: 0 })}
        </span>
        {dir.skillCount > 0 && (
          <button type="button" className="as-dir-view-btn" onClick={onToggleExpanded}>
            {expanded ? t("hideSkills") : t("viewSkills")}
          </button>
        )}
      </div>
      {expanded && (
        <div className="as-dir-skills">
          {skills.length === 0 ? (
            <span className="as-empty">{t("noSkillsInDir")}</span>
          ) : (
            skills.map((skill) => (
              <div className="as-dir-skill" key={skill.name}>
                <span className="as-dir-skill-name">/{skill.name}</span>
                <span className="as-dir-skill-desc">{clamp(skill.description, 140)}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** The settings page body. */
export function AgentSkillsSection({ api, t }: { api: AgentSkillsApi; t: T }) {
  const [view, setView] = useState<AgentSkillsView | undefined>(undefined);
  const [takeover, setTakeover] = useState<PresetTakeoverStatus | undefined>(undefined);
  const [takeoverRestartRequired, setTakeoverRestartRequired] = useState(false);
  const [restarting, setRestartingState] = useState(false);
  // Mirror of `restarting` for async callbacks: while the host is offline the
  // background polls must stay silent instead of flashing load errors.
  const restartingRef = useRef(false);
  const setRestarting = useCallback((next: boolean) => {
    restartingRef.current = next;
    setRestartingState(next);
  }, []);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [sourcesCollapsed, setSourcesCollapsed] = useState(false);
  const [addDirOpen, setAddDirOpen] = useState(false);
  const [addDirText, setAddDirText] = useState("");
  const [dirExpanded, setDirExpanded] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [pendingSkillCount, setPendingSkillCount] = useState(0);
  const baselineEnabled = useRef<Map<string, boolean> | undefined>(undefined);

  type RefreshResult = { ok: true; value: AgentSkillsView } | { ok: false; error: { message: string } };
  type TakeoverResult = { ok: true; value: PresetTakeoverStatus } | { ok: false; error: { message: string } };
  const rememberBaseline = useCallback((next: AgentSkillsView) => {
    if (baselineEnabled.current !== undefined) return;
    baselineEnabled.current = new Map(next.skills.map((skill) => [skill.name, skill.enabled]));
  }, []);
  const updatePendingCount = useCallback((next: AgentSkillsView) => {
    const baseline = baselineEnabled.current;
    if (baseline === undefined) {
      rememberBaseline(next);
      setPendingSkillCount(0);
      return;
    }
    let changed = 0;
    for (const skill of next.skills) {
      const initial = baseline.get(skill.name);
      if (initial !== undefined && initial !== skill.enabled) changed += 1;
    }
    setPendingSkillCount(changed);
  }, [rememberBaseline]);
  const load = useCallback(async (refresh: () => Promise<RefreshResult> = () => api.list()) => {
    if (restartingRef.current) return;
    setError("");
    let result: RefreshResult;
    try {
      result = await refresh();
    } catch (error) {
      // Transport down (e.g. host restarting): never surface as a load error.
      if (restartingRef.current) return;
      setError(t("errorLoad", { message: error instanceof Error ? error.message : String(error) }));
      return;
    }
    if (result.ok) {
      rememberBaseline(result.value);
      setView(result.value);
    } else if (!restartingRef.current) {
      setError(t("errorLoad", { message: result.error.message }));
    }
  }, [api, rememberBaseline, t]);

  const loadTakeover = useCallback(async (refresh: () => Promise<TakeoverResult> = () => api.takeoverStatus()) => {
    if (restartingRef.current) return;
    let result: TakeoverResult;
    try {
      result = await refresh();
    } catch {
      // Transport down (e.g. host restarting): stay silent, the restart poll
      // owns the UI while `restarting` and the next tick retries otherwise.
      return;
    }
    if (result.ok) {
      setTakeover(result.value);
      const pending = readPendingRestart();
      const stillPending = result.value.boot !== undefined
        && pending?.boot === result.value.boot
        && result.value.enabled !== pending.baselineEnabled;
      setTakeoverRestartRequired(stillPending);
      if (pending !== undefined && !stillPending) writePendingRestart(undefined);
    } else if (!restartingRef.current) {
      setError(t("errorLoad", { message: result.error.message }));
    }
  }, [api, t]);

  useEffect(() => {
    setBusy(true);
    void Promise.all([load(), loadTakeover()]).finally(() => setBusy(false));
  }, [load, loadTakeover]);

  // Light polling keeps the page honest about changes made outside this tab
  // (skill files edited on disk, other sessions toggling sources).
  // Paused while restarting: the host is expected to be offline, and the
  // restart poll below owns the UI until the new boot answers.
  useEffect(() => {
    if (restarting) return;
    const timer = window.setInterval(() => {
      void load();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [load, restarting]);

  const mutate = useCallback(async (operation: () => Promise<RefreshResult>, trackSkillChanges = false) => {
    setSaving(true);
    setError("");
    try {
      const result = await operation();
      if (result.ok) {
        if (trackSkillChanges) updatePendingCount(result.value);
        setView(result.value);
      } else {
        setError(t("errorSave", { message: result.error.message }));
      }
    } finally {
      setSaving(false);
    }
  }, [t, updatePendingCount]);

  const changeTakeover = useCallback(async (enabled: boolean) => {
    setSaving(true);
    setError("");
    try {
      const result = enabled ? await api.enableTakeover() : await api.disableTakeover();
      if (result.ok) {
        const pending = readPendingRestart();
        const baselineEnabled = result.value.boot !== undefined && pending?.boot === result.value.boot
          ? pending.baselineEnabled
          : takeover?.enabled ?? !enabled;
        const restartRequired = result.value.enabled !== baselineEnabled;
        setTakeover(result.value);
        setTakeoverRestartRequired(restartRequired);
        writePendingRestart(restartRequired && result.value.boot !== undefined
          ? { boot: result.value.boot, baselineEnabled }
          : undefined);
      } else {
        setError(t("errorSave", { message: result.error.message }));
      }
    } finally {
      setSaving(false);
    }
  }, [api, t, takeover?.enabled]);

  const restartDsh = useCallback(async () => {
    if (restarting) return;
    const previousBoot = takeover?.boot;
    setRestarting(true);
    setError("");

    const deadline = Date.now() + 60_000;
    let sawOffline = false;
    const retry = () => {
      if (Date.now() > deadline) {
        setRestarting(false);
        setError(t("restartTimeout"));
        return;
      }
      window.setTimeout(() => void poll(), 700);
    };
    const poll = async () => {
      try {
        const response = await fetch(`${window.location.origin}/?dsh-agent-skills-restart=${Date.now()}`, {
          cache: "no-store"
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
      } catch {
        sawOffline = true;
        retry();
        return;
      }

      if (previousBoot !== undefined) {
        try {
          const status = await api.takeoverStatus();
          if (status.ok && status.value.boot !== undefined && status.value.boot !== previousBoot) {
            window.location.reload();
            return;
          }
        } catch {
          sawOffline = true;
          retry();
          return;
        }
      }
      if (sawOffline) {
        window.location.reload();
        return;
      }
      retry();
    };

    try {
      const result = await api.restartDsh();
      if (!result.ok) {
        setRestarting(false);
        setError(t("restartFailed", { message: result.error.message }));
        return;
      }
    } catch {
      // The host can close the transport while returning the accepted reply.
    }
    retry();
  }, [api, restarting, setRestarting, t, takeover?.boot]);

  const toggleDirExpanded = (path: string) => {
    setDirExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const filteredSkills = useMemo(() => {
    if (view === undefined) return [];
    const needle = query.trim().toLowerCase();
    if (needle === "") return view.skills;
    return view.skills.filter(
      (skill) => skill.name.toLowerCase().includes(needle) || skill.description.toLowerCase().includes(needle)
    );
  }, [view, query]);

  const filterDirSkills = (dir: DirView) => {
    const needle = query.trim().toLowerCase();
    if (needle === "") return dir.skills;
    return dir.skills.filter(
      (skill) => skill.name.toLowerCase().includes(needle) || skill.description.toLowerCase().includes(needle)
    );
  };

  const visibleDirs = useMemo(() => {
    if (view === undefined || sourcesCollapsed) return [];
    const needle = query.trim().toLowerCase();
    const dirs = view.dirs;
    if (needle === "") return dirs;
    return dirs.filter(
      (dir) =>
        dir.path.toLowerCase().includes(needle) ||
        dir.skills.some(
          (skill) => skill.name.toLowerCase().includes(needle) || skill.description.toLowerCase().includes(needle)
        )
    );
  }, [view, query, sourcesCollapsed]);

  if (view === undefined) {
    return (
      <div className="as-wrap" data-plugin="dsh-agent-skills">
        <h2 className="as-title">{t("title")}</h2>
        <p className="as-subtitle">{t("subtitle")}</p>
        <p className="as-busy">{busy ? t("loading") : ""}</p>
      </div>
    );
  }
  return (
    <div className="as-wrap" data-plugin="dsh-agent-skills">
      <div className="as-sticky-top">
        <h2 className="as-title">{t("title")}</h2>
        <p className="as-subtitle">{t("subtitle")}</p>

        {takeover !== undefined && (
          <div className={takeover.enabled ? "as-takeover as-takeover-enabled" : "as-takeover"}>
            <span className="as-takeover-icon" aria-hidden="true">{takeover.enabled ? "✓" : "→"}</span>
            <div className="as-takeover-copy">
              <strong>{takeover.enabled ? t("takeoverEnabledTitle") : t("takeoverTitle")}</strong>
              <span>
                {takeoverRestartRequired
                  ? takeover.enabled
                    ? t("takeoverRestartDescription")
                    : t("takeoverDisableRestartDescription")
                  : takeover.enabled
                    ? t("takeoverEnabledDescription")
                    : takeover.available
                      ? takeover.writable === false
                        ? t("takeoverReadOnlyDescription")
                        : takeover.configured > 0
                          ? t("takeoverPartialDescription", { configured: takeover.configured, total: takeover.total })
                          : t("takeoverDescription")
                      : t("takeoverUnavailableDescription")}
              </span>
            </div>
            {takeover.available && takeover.writable !== false && (
              <div className="as-takeover-actions">
                <button
                  type="button"
                  className={takeover.enabled || takeoverRestartRequired ? "as-btn as-takeover-action" : "as-btn as-btn-primary as-takeover-action"}
                  disabled={saving || restarting}
                  onClick={() => void changeTakeover(!takeover.enabled)}
                >
                  {takeover.enabled ? t("takeoverDisableAction") : t("takeoverAction")}
                </button>
                {takeoverRestartRequired && (
                  <button
                    type="button"
                    className="as-btn as-btn-primary as-takeover-action"
                    disabled={saving || restarting}
                    onClick={() => void restartDsh()}
                  >
                    <span aria-hidden="true">↻</span>{" "}
                    {restarting ? t("restartingDsh") : t("restartDsh")}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {pendingSkillCount > 0 && (
          <div className="as-refresh-card" role="status">
            <span className="as-refresh-icon" aria-hidden="true">↻</span>
            <span className="as-refresh-message">{t("refreshPending", { n: pendingSkillCount })}</span>
            <button type="button" className="as-btn as-refresh-action" onClick={() => window.location.reload()}>
              {t("refreshPage")}
            </button>
          </div>
        )}

        <input
          className="as-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("searchPlaceholder")}
        />
      </div>

      {error !== "" && <div className="as-error">{error}</div>}

      {/* 来源 row */}
      <div className="as-sources-row">
        <span className="as-sources-label">{t("sources")}</span>
        <span className="as-sources-counts">
          <b>{view.validDirs}</b> {t("validCount", { n: view.validDirs })}
          {" · "}
          <b>{view.missingDirs}</b> {t("missingCount", { n: view.missingDirs })}
        </span>
        <button
          type="button"
          className="as-sources-chevron"
          onClick={() => {
            setSourcesCollapsed((prev) => !prev);
            setAddDirOpen(false);
          }}
          title={sourcesCollapsed ? t("expandAll") : t("collapseAll")}
        >
          {sourcesCollapsed ? "‹" : "⌄"}
        </button>
      </div>

      {/* Directory controls disappear together with the source list. */}
      {!sourcesCollapsed && <div className="as-actions-row">
        <button
          type="button"
          className="as-btn as-btn-primary"
          disabled={saving}
          onClick={() => {
            setAddDirOpen((prev) => !prev);
            setAddDirText("");
          }}
        >
          {t("addDir")}
        </button>
        <button
          type="button"
          className="as-btn"
          disabled={saving}
          onClick={() => {
            setBusy(true);
            void mutate(() => api.rescan()).finally(() => setBusy(false));
          }}
        >
          {t("rescan")}
        </button>
        <div className="as-actions-spacer" />
        <button type="button" className="as-btn" disabled={saving} onClick={() => {
          setSourcesCollapsed(true);
          setAddDirOpen(false);
        }}>
          {t("collapseAll")}
        </button>
      </div>}

      {!sourcesCollapsed && addDirOpen && (
        <div className="as-add-row">
          <input
            className="as-add-input"
            value={addDirText}
            onChange={(event) => setAddDirText(event.target.value)}
            placeholder={t("addDirPlaceholder")}
            onKeyDown={(event) => {
              if (event.key === "Enter" && addDirText.trim() !== "") {
                const path = addDirText.trim();
                setAddDirOpen(false);
                void mutate(() => api.addDir({ path }));
              }
              if (event.key === "Escape") setAddDirOpen(false);
            }}
          />
          <button
            type="button"
            className="as-btn as-btn-primary"
            disabled={addDirText.trim() === ""}
            onClick={() => {
              const path = addDirText.trim();
              setAddDirOpen(false);
              void mutate(() => api.addDir({ path }));
            }}
          >
            {t("addConfirm")}
          </button>
          <button type="button" className="as-btn" onClick={() => setAddDirOpen(false)}>
            {t("addCancel")}
          </button>
        </div>
      )}

      {/* directory cards */}
      {!sourcesCollapsed && (
        <div className="as-dir-list">
          {visibleDirs.length === 0 ? (
            <div className="as-empty">{query.trim() === "" ? t("emptyDirs") : t("noMatch")}</div>
          ) : (
            visibleDirs.map((dir) => (
              <DirCard
                key={dir.path}
                dir={dir}
                skills={filterDirSkills(dir)}
                t={t}
                expanded={dirExpanded.has(dir.path)}
                onToggleExpanded={() => toggleDirExpanded(dir.path)}
                onToggleEnabled={(next) => void mutate(() => api.toggleDir({ path: dir.path, enabled: next }), true)}
                onRemove={() => void mutate(() => api.removeDir({ path: dir.path }))}
              />
            ))
          )}
        </div>
      )}

      {/* enabled skills */}
      <h3 className="as-skills-header">
        <span className="as-skills-header-title">{t("enabledLabel")}</span>
        <span className="as-skills-header-stats">
          {t("enabledStats", {
            total: view.counts.total,
            custom: view.counts.custom,
            global: view.counts.global,
            builtin: view.counts.builtin
          })}
        </span>
      </h3>
      <div className="as-skill-grid">
        {filteredSkills.length === 0 ? (
          <div className="as-empty">{query.trim() === "" ? t("noSkills") : t("noMatch")}</div>
        ) : (
          filteredSkills.map((skill) => {
            const tagClass =
              skill.kind === "custom" ? "as-tag-custom" : skill.kind === "builtin" ? "as-tag-builtin" : "as-tag-global";
            const tagLabel =
              skill.kind === "custom" ? t("tagCustom") : skill.kind === "builtin" ? t("tagBuiltin") : t("tagGlobal");
            return (
              <div className="as-skill-card" key={skill.name}>
                <div className="as-skill-row">
                  <span className="as-skill-name">/{skill.name}</span>
                  <div className="as-skill-row-actions">
                    <span className={"as-tag " + tagClass}>{tagLabel}</span>
                    <Switch
                      checked={skill.enabled}
                      disabled={saving || !skill.toggleable}
                      onChange={(next) => void mutate(() => api.toggleSkill({ name: skill.name, enabled: next }), true)}
                      label={skill.enabled ? t("enabled") : t("disabled")}
                    />
                  </div>
                </div>
                {skill.directory !== undefined && <div className="as-skill-dir">{skill.directory}</div>}
                <SkillDescription text={skill.description} t={t} />
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
