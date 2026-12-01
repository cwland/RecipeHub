import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { recipesChanged } from "../../recipes";
import { showingInWindow, startedInBackground } from "../BackgroundPill";
import type { ImportJob } from "./ImportDialog";
import { minutesText, stepsFor } from "./importSteps";

// Several links imported at once: each is its own import, with a row saying where it is (a dot per
// step), a ring for how many are in, and, once they're all in, what to do with them next.

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};
const DOING: Record<string, string> = { open: "Opening the page…", find: "Finding the recipe…", tidy: "Tidying ingredients…", photo: "Saving the photo…", save: "Saving…" };
const TILES = ["#138a45", "#a8461a", "#2f5f80", "#7a5a1f", "#6a4c93", "#a63a32"];
const DOT = { done: "bg-action", active: "bg-warning motion-safe:animate-pulse", todo: "bg-line", failed: "bg-error" } as const;
const finished = (j: ImportJob) => j.status === "done" || j.status === "failed";

function rowFor(j: ImportJob): { status: string; tone: string; open?: number } {
  const r = j.result;
  if (j.status === "done" && r?.duplicateOf) return { status: "Already in your recipes", tone: "text-muted", open: r.duplicateOf };
  if (j.status === "done") {
    const bits = ["Imported", r?.found?.servings ? `serves ${r.found.servings}` : null, r?.found?.minutes ? minutesText(r.found.minutes) : null].filter(Boolean);
    return { status: bits.join(" · "), tone: "text-link", open: r?.recipeId };
  }
  if (j.status === "failed") return { status: j.error ?? "Couldn't be imported", tone: "text-error" };
  if (j.status === "queued") return { status: "Waiting", tone: "text-muted" };
  return { status: DOING[r?.stage ?? "open"], tone: "text-ink" };
}

export function ManyImports({ start, canImprove, onClose }: { start: ImportJob[]; canImprove: boolean; onClose: () => void }) {
  const [jobs, setJobs] = useState(start);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const left = jobs.filter((j) => !finished(j)).length;
  const inCount = jobs.length - left;
  const recipes = jobs.filter((j) => j.status === "done" && j.result?.recipeId).length;

  // Follow the ones still going
  useEffect(() => {
    if (!left) return;
    const t = setTimeout(async () => {
      const next = await Promise.all(jobs.map((j) => (finished(j) || j.id < 0 ? j : api<ImportJob>("GET", `/api/imports/${j.id}`).catch(() => j))));
      setJobs(next);
    }, 1000);
    return () => clearTimeout(t);
  }, [jobs, left]);
  // A recipe came in: the list behind the window reloads
  const seen = useRef(0);
  useEffect(() => {
    if (recipes > seen.current) recipesChanged();
    seen.current = recipes;
  }, [recipes]);
  // While they're shown here, the pill at the top leaves them out
  useEffect(() => {
    const ids = start.map((j) => j.id).filter((id) => id > 0);
    ids.forEach((id) => showingInWindow(id, true));
    return () => ids.forEach((id) => showingInWindow(id, false));
  }, [start]);

  const retry = async (j: ImportJob) => {
    try {
      const again = await api<ImportJob>("POST", `/api/imports/${j.id}/retry`, {});
      setJobs((js) => js.map((x) => (x.id === j.id ? again : x)));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  // Review them one by one, or improve them all in the background: put together first
  const together = async (then: "review" | "auto") => {
    setBusy(true);
    setError("");
    try {
      const group = await api<ImportJob>("POST", "/api/imports/together", { jobs: jobs.filter((j) => j.id > 0).map((j) => j.id) });
      if (then === "auto") startedInBackground((await api<ImportJob>("POST", `/api/imports/${group.id}/improve`)) as never);
      onClose();
      if (then === "review") window.location.hash = `#/recipes/review/${group.id}`;
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const background = () => {
    for (const j of jobs) if (j.id > 0 && !finished(j)) (showingInWindow(j.id, false), startedInBackground(j as never));
    onClose();
  };

  const C = 2 * Math.PI * 30;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <div role="progressbar" aria-label="Recipes finished" aria-valuemin={0} aria-valuemax={jobs.length} aria-valuenow={inCount} className="relative size-[76px] shrink-0">
          <svg viewBox="0 0 72 72" className="size-full -rotate-90" aria-hidden>
            <circle cx="36" cy="36" r="30" fill="none" strokeWidth="8" className="stroke-line" />
            <circle cx="36" cy="36" r="30" fill="none" strokeWidth="8" strokeLinecap="round" className="stroke-action transition-[stroke-dasharray] duration-500" strokeDasharray={`${(C * inCount) / jobs.length} ${C}`} />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center font-bold">
            {inCount}/{jobs.length}
          </span>
        </div>
        <div>
          <p className="text-lg font-bold">{left ? `${inCount} in, ${left} to go` : "All done"}</p>
          <p className="text-sm text-subtle">{left ? "One at a time. Each dot is a step: open, find, tidy, photo, save." : `${recipes} recipe${recipes === 1 ? "" : "s"} added.`}</p>
        </div>
      </div>

      <ul aria-label="Recipes" className="max-h-[50vh] overflow-y-auto rounded-xl border border-line">
        {jobs.map((j, i) => {
          const row = rowFor(j);
          const host = hostOf(j.source);
          const title = j.result?.title ?? host;
          const working = !finished(j) && j.status === "running";
          return (
            <li key={j.id} aria-current={working ? "true" : undefined} className={`flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0 sm:px-4 ${working ? "bg-pressed" : "bg-container"}`}>
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg font-bold text-white" style={{ background: TILES[i % TILES.length] }}>
                {title.charAt(0).toUpperCase()}
              </span>
              {/* (on a phone the dots and where it is sit under the name) */}
              <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                <span className="min-w-0 sm:flex-1">
                  <span className="block truncate font-semibold">{title}</span>
                  <span className="hidden truncate text-xs text-muted sm:block">{host}</span>
                </span>
                <span className="flex flex-col gap-1 sm:w-52 sm:shrink-0">
                  <span aria-hidden className="flex gap-1.5">
                    {stepsFor(j).map((s) => (
                      <i key={s.key} className={`size-2.5 rounded-full ${DOT[j.status === "queued" ? "todo" : s.state]}`} />
                    ))}
                  </span>
                  <span className={`text-sm font-semibold ${row.tone}`}>{row.status}</span>
                </span>
              </span>
              <span className="w-14 shrink-0 text-right">
                {row.open && (
                  <a href={`#/recipes/${row.open}`} onClick={onClose} aria-label={`Open ${title}`} className="text-sm font-semibold text-link hover:underline">
                    Open
                  </a>
                )}
                {j.status === "failed" && j.id > 0 && (
                  <button type="button" onClick={() => void retry(j)} aria-label={`Try ${host} again`} className="text-sm font-semibold text-link hover:underline">
                    Retry
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      {error && (
        <p role="alert" className="rounded-lg bg-error-subtle px-4 py-3 text-error">
          {error}
        </p>
      )}
      {left > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-subtle">It keeps going if you close this window.</p>
          <button type="button" onClick={background} className="rounded-lg border border-strong px-4 py-2.5 text-sm font-semibold text-link hover:bg-pressed">
            Keep going in the background
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {canImprove && recipes > 0 && (
            <>
              <button type="button" disabled={busy} onClick={() => void together("review")} className="rounded-lg bg-action px-4 py-2.5 font-semibold text-white hover:opacity-90 disabled:opacity-60">
                Review each with AI
              </button>
              <button type="button" disabled={busy} onClick={() => void together("auto")} className="rounded-lg border border-strong px-4 py-2.5 font-semibold hover:bg-pressed disabled:opacity-60">
                Improve all automatically
              </button>
            </>
          )}
          <a href="#/recipes" onClick={onClose} className="ml-auto px-2 py-2.5 font-semibold text-link hover:underline">
            See your recipes
          </a>
        </div>
      )}
    </div>
  );
}
