import type { ImportJob } from "./ImportDialog";

// The steps the import window shows for one recipe (a link, pasted text or a photo), and what was
// found along the way. The server says which step it's on (result.stage) and what it found.

export type Stage = "open" | "find" | "tidy" | "photo" | "save";
export type StepState = "done" | "active" | "todo" | "failed";
export interface Step {
  key: Stage;
  label: string;
  state: StepState;
}

const LABELS: Record<ImportJob["kind"], [Stage, string][]> = {
  "import-url": [
    ["open", "Open the page"],
    ["find", "Find the recipe"],
    ["tidy", "Tidy ingredients"],
    ["photo", "Save the photo"],
    ["save", "Save to your recipes"],
  ],
  "import-text": [
    ["find", "Read the recipe"],
    ["tidy", "Tidy ingredients"],
    ["save", "Save to your recipes"],
  ],
  "import-photo": [
    ["find", "Read the photo"],
    ["tidy", "Tidy ingredients"],
    ["photo", "Keep the dish photo"],
    ["save", "Save to your recipes"],
  ],
  "import-file": [],
};

// Imports that get the steps view (a file has its own)
export const hasSteps = (kind: ImportJob["kind"]) => kind === "import-url" || kind === "import-text" || kind === "import-photo";

export function stepsFor(job: ImportJob): Step[] {
  const list = LABELS[job.kind] ?? [];
  const at = Math.max(0, list.findIndex(([k]) => k === job.result?.stage));
  return list.map(([key, label], i) => ({
    key,
    label,
    state: job.status === "done" ? "done" : i < at ? "done" : i > at ? "todo" : job.status === "failed" ? "failed" : "active",
  }));
}

export const minutesText = (m: number) => {
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return h ? `${h} hr${rest ? ` ${rest} min` : ""}` : `${m} min`;
};

const HOW: Record<string, string> = { "schema.org": "The site's recipe data", ai: "Your AI", text: "Plain text", photo: "Your AI (photo)" };

// Source, how it was read, servings, time, ingredients, steps: null until known.
// Once the recipe is read, a recipe that doesn't give servings or a time says so.
export function factsFor(job: ImportJob): { label: string; value: string | null }[] {
  const r = job.result;
  const f = r?.found;
  const read = f?.ingredients !== undefined;
  const how = r?.savedCopy ? `A saved copy (${r.savedCopy.from})` : r?.fromFeed ? "The feed's copy" : f?.how ? (HOW[f.how] ?? null) : null;
  const orNot = (v: string | null) => v ?? (read ? "Not given" : null);
  return [
    { label: "Source", value: f?.source ?? null },
    { label: "Read with", value: how },
    { label: "Serves", value: orNot(f?.servings != null ? String(f.servings) : null) },
    { label: "Time", value: orNot(f?.minutes ? minutesText(f.minutes) : null) },
    { label: "Ingredients", value: f?.ingredients !== undefined ? String(f.ingredients) : null },
    { label: "Steps", value: f?.steps !== undefined ? String(f.steps) : null },
  ];
}
