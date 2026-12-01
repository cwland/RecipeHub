import type { StepState } from "./importSteps";

// A batch, one row per recipe: a ring for how many are finished, and for each recipe a short bar
// of its steps and where it is. A file's recipes are read, then added; Improve all asks the AI
// about each one, then saves the changes.

export interface BatchItem {
  title: string;
  state: string;
  recipeId?: number;
}
type Kind = "file" | "improve";
interface Row {
  segments: StepState[];
  status: string;
  tone: "working" | "good" | "quiet" | "bad";
  finished: boolean;
}

const ROWS: Record<Kind, Record<string, Row>> = {
  file: {
    waiting: { segments: ["done", "todo"], status: "Waiting", tone: "quiet", finished: false },
    adding: { segments: ["done", "active"], status: "Adding…", tone: "working", finished: false },
    added: { segments: ["done", "done"], status: "Added", tone: "good", finished: true },
    skipped: { segments: ["done", "done"], status: "Already in your recipes", tone: "quiet", finished: true },
    failed: { segments: ["done", "failed"], status: "Couldn't be added", tone: "bad", finished: true },
  },
  improve: {
    waiting: { segments: ["todo", "todo"], status: "Waiting", tone: "quiet", finished: false },
    checking: { segments: ["active", "todo"], status: "Asking your AI…", tone: "working", finished: false },
    saving: { segments: ["done", "active"], status: "Saving the changes…", tone: "working", finished: false },
    improved: { segments: ["done", "done"], status: "Improved", tone: "good", finished: true },
    unchanged: { segments: ["done", "done"], status: "No changes needed", tone: "good", finished: true },
    failed: { segments: ["failed", "todo"], status: "Couldn't be improved", tone: "bad", finished: true },
    skipped: { segments: ["todo", "todo"], status: "Deleted since", tone: "quiet", finished: true },
  },
};

export const rowFor = (kind: Kind, item: BatchItem): Row => ROWS[kind][item.state] ?? ROWS[kind].waiting;

const SEGMENT: Record<StepState, string> = {
  done: "bg-action",
  active: "bg-warning motion-safe:animate-pulse",
  todo: "bg-line",
  failed: "bg-error",
};
const TONE: Record<Row["tone"], string> = { working: "text-ink", good: "text-link", quiet: "text-muted", bad: "text-error" };
// Tile colours for the recipes' initials (dark enough for white letters)
const TILES = ["#138a45", "#a8461a", "#7a5a1f", "#a63a32", "#2f5f80", "#6a4c93"];

export function BatchRows({ kind, items }: { kind: Kind; items: BatchItem[] }) {
  const rows = items.map((item) => ({ item, ...rowFor(kind, item) }));
  const finished = rows.filter((r) => r.finished).length;
  const total = items.length;
  const C = 2 * Math.PI * 30;
  const legend = kind === "file" ? ["Read", "Add"] : ["Ask your AI", "Save"];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <div role="progressbar" aria-label="Recipes finished" aria-valuemin={0} aria-valuemax={total} aria-valuenow={finished} className="relative size-[72px] shrink-0">
          <svg viewBox="0 0 72 72" className="size-full -rotate-90" aria-hidden>
            <circle cx="36" cy="36" r="30" fill="none" strokeWidth="8" className="stroke-line" />
            <circle cx="36" cy="36" r="30" fill="none" strokeWidth="8" strokeLinecap="round" className="stroke-action transition-[stroke-dasharray] duration-500" strokeDasharray={`${total ? (C * finished) / total : 0} ${C}`} />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold">
            {finished}/{total}
          </span>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-subtle">
          <span className="flex items-center gap-1.5">
            <i className="h-1.5 w-4 rounded-full bg-action" aria-hidden />
            Done
          </span>
          <span className="flex items-center gap-1.5">
            <i className="h-1.5 w-4 rounded-full bg-warning" aria-hidden />
            Working
          </span>
          <span className="flex items-center gap-1.5">
            <i className="h-1.5 w-4 rounded-full bg-line" aria-hidden />
            Waiting
          </span>
          <span className="w-full">Each bar: {legend.join(" · ")}</span>
        </div>
      </div>
      <ul aria-label="Recipes" className="max-h-[50vh] overflow-y-auto rounded-xl border border-line bg-container">
        {rows.map(({ item, segments, status, tone, finished: over }, i) => (
          <li key={i} aria-current={tone === "working" ? "true" : undefined} className={`flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0 sm:px-4 ${tone === "working" ? "bg-pressed" : ""}`}>
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg font-semibold text-white" style={{ background: TILES[i % TILES.length] }}>
              {item.title.trim().charAt(0).toUpperCase() || "?"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{item.title}</span>
              <span className={`block text-sm ${TONE[tone]}`}>{status}</span>
            </span>
            <span aria-hidden className="hidden w-28 gap-1 sm:flex">
              {segments.map((s, k) => (
                <i key={k} className={`h-2 flex-1 rounded-full ${SEGMENT[s]}`} />
              ))}
            </span>
            <span className="w-12 shrink-0 text-right">
              {over && item.recipeId && tone !== "bad" && (
                <a href={`#/recipes/${item.recipeId}`} aria-label={`Open ${item.title}`} className="text-sm font-semibold text-link hover:underline">
                  Open
                </a>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
