import { useEffect, useState, type ReactNode } from "react";
import { BookmarkCheck, Check, Globe, ImageDown, ListChecks, ScanSearch, X, type LucideIcon } from "lucide-react";
import type { ImportJob } from "./ImportDialog";
import { factsFor, stepsFor, type Stage, type StepState } from "./importSteps";

// A single import as it happens: the steps in a row (done, going on, still to come, or where it
// stopped), a line on what it's doing now, and what's been found so far.

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

const ICONS: Record<Stage, LucideIcon> = { open: Globe, find: ScanSearch, tidy: ListChecks, photo: ImageDown, save: BookmarkCheck };

// What each step is doing, in a sentence
function now(job: ImportJob, stage: Stage): [string, string] {
  const r = job.result;
  const site = r?.found?.source ?? hostOf(job.source);
  if (r?.blocked && r.trying) {
    const why = { captcha: "it asked for a security check", paywall: "it's behind a paywall or sign-in", refused: "it turned RecipeHub away", "rate-limited": "it's limiting requests right now", unavailable: "it's unavailable right now" }[r.blocked.reason];
    return ["Trying a saved copy", `Couldn't get the recipe from ${hostOf(r.blocked.url)}: ${why}. Trying a saved copy on ${r.trying === "Wayback Machine" ? "the Wayback Machine" : r.trying}…`];
  }
  switch (stage) {
    case "open":
      return [`Opening ${hostOf(job.source)}`, "Downloading the page, without the ads and the life story."];
    case "find":
      if (job.kind === "import-photo") return ["Reading the photo", "Your AI is reading the recipe from the picture. Handwriting can take a little longer."];
      if (job.kind === "import-text") return ["Reading the recipe", "Finding the name, ingredients and steps. Without Ingredients and Instructions headings, your AI reads it."];
      return ["Finding the recipe", `Looking for the recipe on ${site}. When the site doesn't include recipe data, your AI reads the page, which takes a little longer.`];
    case "tidy":
      return ["Tidying ingredients", "Writing amounts as numbers (“One pound of” becomes “1 lb”), so scaling and grocery lists work."];
    case "photo":
      return ["Saving the photo", "Keeping a copy here, so it stays even if the site changes."];
    case "save":
      return ["Saving to your recipes", "Almost done."];
  }
}

// Shown steps catch up one at a time, so a fast import still reads as a sequence
function useCatchUp(target: number, finished: boolean) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (shown > target) return setShown(target);
    if (shown === target) return;
    const t = setTimeout(() => setShown((s) => Math.min(s + 1, target)), finished ? 110 : 280);
    return () => clearTimeout(t);
  }, [shown, target, finished]);
  return shown;
}

const CIRCLE: Record<StepState, string> = {
  done: "border-action bg-action text-white",
  active: "border-warning bg-container text-ink motion-safe:animate-[importPulse_1.4s_ease-out_infinite]",
  todo: "border-strong bg-page text-inactive",
  failed: "border-error bg-error-subtle text-error",
};

// The steps in a row, joined by a line that fills as they're done (an import, or the AI check)
export function StepTrack({ label, steps, fill }: { label: string; steps: { key: string; label: string; state: StepState; Icon: LucideIcon }[]; fill: number }) {
  return (
    <div className="relative">
      <div aria-hidden className="absolute top-6 h-1 rounded-full bg-line" style={{ left: `${50 / steps.length}%`, right: `${50 / steps.length}%` }}>
        <div className="h-1 rounded-full bg-action transition-[width] duration-500 ease-out" style={{ width: `${fill}%` }} />
      </div>
      <ol aria-label={label} className="relative grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s) => {
          const st = s.state;
          const Icon = st === "done" ? Check : st === "failed" ? X : s.Icon;
          return (
            <li key={s.key} data-state={st} aria-current={st === "active" ? "step" : undefined} className="flex flex-col items-center gap-2 px-1 text-center">
              <span className={`flex size-12 items-center justify-center rounded-full border-2 transition-colors duration-300 ${CIRCLE[st]}`}>
                <Icon className="size-5" strokeWidth={st === "done" ? 2.6 : 1.9} aria-hidden />
              </span>
              <span className={`text-xs font-semibold leading-tight sm:text-sm ${st === "todo" ? "text-muted" : st === "failed" ? "text-error" : "text-ink"}`}>{s.label}</span>
              <span className="sr-only">{st === "done" ? "done" : st === "active" ? "in progress" : st === "failed" ? "stopped here" : "to come"}</span>
            </li>
          );
        })}
      </ol>
      <style>{"@keyframes importPulse{0%{box-shadow:0 0 0 0 rgb(242 162 12 / .45)}100%{box-shadow:0 0 0 12px rgb(242 162 12 / 0)}}"}</style>
    </div>
  );
}

// What's going on now, in a sentence or two (role status, so screen readers hear it)
export function NowPanel({ Icon, title, text, finished, children }: { Icon: LucideIcon; title: string; text: string; finished?: boolean; children?: ReactNode }) {
  return (
    <div role="status" aria-label="Now" aria-live="polite" className="flex items-start gap-4 rounded-xl border border-line bg-container p-4">
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${finished ? "bg-success-subtle text-action" : "bg-pressed text-action"}`}>
        <Icon className="size-5" strokeWidth={1.9} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="mt-0.5 block text-sm text-subtle">{text}</span>
        {children}
      </span>
    </div>
  );
}

export function ImportSteps({ job, onBackground }: { job: ImportJob; onBackground?: () => void }) {
  const steps = stepsFor(job);
  const finished = job.status === "done";
  const failed = job.status === "failed";
  const target = finished ? steps.length : Math.max(0, steps.findIndex((s) => s.state === "active" || s.state === "failed"));
  const shown = useCatchUp(target, finished);
  const state = (i: number): StepState => (i < shown ? "done" : i > shown ? "todo" : failed && shown === target ? "failed" : "active");
  const current = steps[Math.min(shown, steps.length - 1)];
  const [title, text] = finished && shown >= steps.length ? ["Imported", "Opening the recipe…"] : now(job, current.key);
  const NowIcon = finished && shown >= steps.length ? Check : ICONS[current.key];
  const facts = factsFor(job);
  const fill = steps.length > 1 ? (Math.min(shown, steps.length - 1) / (steps.length - 1)) * 100 : 0;

  return (
    <div className="mt-5 flex flex-col gap-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted">
        {job.kind === "import-url" ? `Importing from ${hostOf(job.source)}` : job.kind === "import-photo" ? "Importing from your photo" : "Importing your pasted recipe"}
      </p>

      <StepTrack label="Import steps" steps={steps.map((s, i) => ({ key: s.key, label: s.label, state: state(i), Icon: ICONS[s.key] }))} fill={fill} />

      {!failed && <NowPanel Icon={NowIcon} title={title} text={text} finished={finished && shown >= steps.length} />}

      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Found so far</p>
        <ul aria-label="Found so far" className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {facts.map((f) => (
            <li key={f.label} data-known={f.value !== null} className={`rounded-lg px-3 py-2 ${f.value !== null ? "border border-line bg-container" : "border border-dashed border-strong"}`}>
              <span className="block text-xs text-muted">{f.label}</span>
              <span className={`block truncate font-semibold ${f.value !== null ? "text-ink" : "text-inactive"}`}>{f.value ?? "—"}</span>
            </li>
          ))}
        </ul>
      </div>

      {onBackground && !finished && !failed && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-subtle">It keeps going if you close this window.</p>
          <button type="button" onClick={onBackground} className="rounded-lg px-3 py-2 text-sm font-semibold text-link hover:bg-pressed">
            Keep going in the background
          </button>
        </div>
      )}
    </div>
  );
}
