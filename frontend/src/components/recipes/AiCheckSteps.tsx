import { BookOpen, ListChecks, Flame, Sparkles, ClipboardCheck, type LucideIcon } from "lucide-react";
import { NowPanel, StepTrack } from "./ImportSteps";

// Improve with AI while it works: the same steps-in-a-row as an import (read the recipe, ask your
// AI, check its answer, nutrition, ready to review) and a line on what's going on now. Which AI
// service and how long each wait took stay out of it; a slow service can be passed over with
// "Try your backup AI" when there's another one to ask.

export type CheckStage = "read" | "ask" | "check" | "nutrition" | "done";
export interface CheckLine {
  text: string;
  stage?: CheckStage;
  detail?: string; // the AI thinking / writing, as it goes
  words?: number;
  skip?: { id: string; name: string };
}

const STEPS: [CheckStage, string, LucideIcon][] = [
  ["read", "Read the recipe", BookOpen],
  ["ask", "Ask your AI", Sparkles],
  ["check", "Check the answer", ClipboardCheck],
  ["nutrition", "Nutrition", Flame],
  ["done", "Ready to review", ListChecks],
];

// A line from a server that doesn't say its stage: worked out from its words
export function stageOf(l: CheckLine): CheckStage {
  if (l.stage) return l.stage;
  if (/^Reading “/.test(l.text)) return "read";
  if (/^Answer received/.test(l.text)) return "check";
  if (/nutrition/i.test(l.text)) return "nutrition";
  if (/^Asking |didn't answer|^Skipped /.test(l.text)) return "ask";
  return "done";
}

export function AiCheckSteps({ lines, onSkip }: { lines: CheckLine[]; onSkip: (s: { id: string; name: string }) => void }) {
  const last = lines[lines.length - 1];
  const stage = last ? stageOf(last) : "read";
  const at = STEPS.findIndex(([k]) => k === stage);
  const [title, text] = now(stage, last);
  return (
    <div className="flex flex-col gap-5">
      <StepTrack label="AI check steps" steps={STEPS.map(([key, label, Icon], i) => ({ key, label, Icon, state: i < at ? "done" : i === at ? "active" : "todo" }))} fill={(at / (STEPS.length - 1)) * 100} />
      <NowPanel Icon={STEPS[at][2]} title={title} text={text}>
        {last?.words !== undefined && (
          <span className="mt-3 flex items-center gap-3">
            <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-pressed">
              <span className="block h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${Math.min(100, 8 + last.words / 6)}%` }} />
            </span>
            <span className="text-sm font-semibold text-subtle">{last.words} words written so far</span>
          </span>
        )}
      </NowPanel>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-subtle">
        <span>Nothing changes until you say so.</span>
        {last?.skip && (
          <span>
            Taking a while?{" "}
            <button type="button" onClick={() => onSkip(last.skip!)} className="font-semibold text-link hover:underline">
              Try your backup AI
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

function now(stage: CheckStage, l: CheckLine | undefined): [string, string] {
  switch (stage) {
    case "read":
      return ["Reading the recipe", "Looking over the ingredients and steps."];
    case "ask":
      if (l?.words !== undefined || /is writing/.test(l?.detail ?? "")) return ["Your AI is writing", "Writing out fuller steps and checking each amount."];
      if (/is thinking/.test(l?.detail ?? "")) return ["Your AI is thinking", "Looking for short steps to expand, amounts to fix, and a category and tags."];
      if (/didn't answer/.test(l?.text ?? "")) return ["Asking your backup AI", "The first one didn't answer, so the next one is having a go."];
      return ["Your AI is reading the recipe", "This usually takes from 10 seconds to a couple of minutes, longer on an AI at home."];
    case "check":
      return ["Checking the answer", "Making sure nothing was added that isn't in your recipe."];
    case "nutrition":
      return ["Working out nutrition", "Adding up each ingredient."];
    case "done":
      return ["Ready to review", "Putting the suggestions together."];
  }
}
