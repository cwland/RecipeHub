import { describe, expect, it } from "vitest";
import { factsFor, minutesText, stepsFor } from "./importSteps";

const job = (over: Record<string, unknown>) => ({ id: 1, kind: "import-url", status: "running", source: "https://www.budgetbytes.com/lemon-chicken", result: null, error: null, createdAt: "", ...over }) as never;
const states = (j: never) => stepsFor(j).map((s) => `${s.key}:${s.state}`);

describe("the steps of a single import", () => {
  it("a link has five: open, find, tidy, photo, save", () => {
    expect(stepsFor(job({})).map((s) => s.label)).toEqual(["Open the page", "Find the recipe", "Tidy ingredients", "Save the photo", "Save to your recipes"]);
  });

  it("pasted text has no page to open and no photo; a photo is read rather than found", () => {
    expect(stepsFor(job({ kind: "import-text" })).map((s) => s.key)).toEqual(["find", "tidy", "save"]);
    expect(stepsFor(job({ kind: "import-photo" })).map((s) => s.label)).toEqual(["Read the photo", "Tidy ingredients", "Keep the dish photo", "Save to your recipes"]);
  });

  it("before the server says, the first step is the one going on", () => {
    expect(states(job({ status: "queued" }))).toEqual(["open:active", "find:todo", "tidy:todo", "photo:todo", "save:todo"]);
  });

  it("the steps before the current one are done", () => {
    expect(states(job({ result: { stage: "tidy" } }))).toEqual(["open:done", "find:done", "tidy:active", "photo:todo", "save:todo"]);
  });

  it("finished: every step is done", () => {
    expect(states(job({ status: "done", result: { recipeId: 5 } }))).toEqual(["open:done", "find:done", "tidy:done", "photo:done", "save:done"]);
  });

  it("failed: the step it stopped on is marked", () => {
    expect(states(job({ status: "failed", result: { stage: "find" } }))).toEqual(["open:done", "find:failed", "tidy:todo", "photo:todo", "save:todo"]);
    expect(states(job({ status: "failed", result: null }))).toEqual(["open:failed", "find:todo", "tidy:todo", "photo:todo", "save:todo"]);
  });
});

describe("what was found so far", () => {
  it("each fact has a value once it's known, and none before", () => {
    const f = factsFor(job({ result: { found: { source: "Budget Bytes", how: "schema.org", servings: 4, minutes: 35, ingredients: 9, steps: 6 } } }));
    expect(f.map((x) => [x.label, x.value])).toEqual([
      ["Source", "Budget Bytes"],
      ["Read with", "The site's recipe data"],
      ["Serves", "4"],
      ["Time", "35 min"],
      ["Ingredients", "9"],
      ["Steps", "6"],
    ]);
    expect(factsFor(job({})).every((x) => x.value === null)).toBe(true);
  });

  it("says when AI, a saved copy or the feed's copy was used", () => {
    expect(factsFor(job({ result: { found: { how: "ai" } } }))[1].value).toBe("Your AI");
    expect(factsFor(job({ result: { found: { how: "schema.org" }, savedCopy: { from: "Wayback Machine", url: "x" } } }))[1].value).toBe("A saved copy (Wayback Machine)");
    expect(factsFor(job({ result: { found: { how: "ai" }, fromFeed: true } }))[1].value).toBe("The feed's copy");
  });

  it("a recipe that gives no servings or time says so once the recipe is read", () => {
    const f = factsFor(job({ result: { found: { source: "x", how: "text", servings: null, minutes: null, ingredients: 2, steps: 1 } } }));
    expect(f.find((x) => x.label === "Serves")!.value).toBe("Not given");
    expect(f.find((x) => x.label === "Time")!.value).toBe("Not given");
  });

  it("times read naturally", () => {
    expect([minutesText(35), minutesText(60), minutesText(75), minutesText(150)]).toEqual(["35 min", "1 hr", "1 hr 15 min", "2 hr 30 min"]);
  });
});
