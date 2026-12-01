import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BatchRows, rowFor } from "./BatchRows";
import BatchProgress from "./BatchProgress";
import ImportDialog from "./ImportDialog";
import { fakeServer } from "../../test/fakeServer";

// A batch shown one row per recipe: a ring for how many are finished, and for each recipe a short
// bar of its steps and a line saying where it is
describe("one recipe's row", () => {
  it("Improve all: ask the AI, then save", () => {
    expect(rowFor("improve", { title: "Chili", state: "waiting" })).toMatchObject({ segments: ["todo", "todo"], status: "Waiting", finished: false });
    expect(rowFor("improve", { title: "Chili", state: "checking" })).toMatchObject({ segments: ["active", "todo"], status: "Asking your AI…" });
    expect(rowFor("improve", { title: "Chili", state: "saving" })).toMatchObject({ segments: ["done", "active"], status: "Saving the changes…" });
    expect(rowFor("improve", { title: "Chili", state: "improved", recipeId: 3 })).toMatchObject({ segments: ["done", "done"], status: "Improved", finished: true });
    expect(rowFor("improve", { title: "Chili", state: "unchanged", recipeId: 3 })).toMatchObject({ segments: ["done", "done"], status: "No changes needed", finished: true });
    expect(rowFor("improve", { title: "Chili", state: "failed" })).toMatchObject({ segments: ["failed", "todo"], status: "Couldn't be improved", finished: true });
  });

  it("a file: read, then add", () => {
    expect(rowFor("file", { title: "Chili", state: "waiting" })).toMatchObject({ segments: ["done", "todo"], status: "Waiting" });
    expect(rowFor("file", { title: "Chili", state: "adding" })).toMatchObject({ segments: ["done", "active"], status: "Adding…" });
    expect(rowFor("file", { title: "Chili", state: "added", recipeId: 3 })).toMatchObject({ segments: ["done", "done"], status: "Added", finished: true });
    expect(rowFor("file", { title: "Chili", state: "skipped" })).toMatchObject({ status: "Already in your recipes", finished: true });
  });
});

describe("the rows", () => {
  const items = [
    { title: "Chili", state: "improved", recipeId: 1 },
    { title: "Stew", state: "checking", recipeId: 2 },
    { title: "Toast", state: "waiting", recipeId: 3 },
  ];

  it("a ring says how many are finished; each recipe has its row; finished ones can be opened", () => {
    render(<BatchRows kind="improve" items={items} />);
    expect(screen.getByRole("progressbar", { name: "Recipes finished" })).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByText("1/3")).toBeInTheDocument();
    const rows = within(screen.getByRole("list", { name: "Recipes" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining("Chili"), expect.stringContaining("Stew"), expect.stringContaining("Toast")]);
    expect(within(rows[0]).getByRole("link", { name: "Open Chili" })).toHaveAttribute("href", "#/recipes/1");
    expect(within(rows[1]).queryByRole("link")).toBeNull();
    expect(rows[1]).toHaveTextContent("Asking your AI…");
    expect(rows[1]).toHaveAttribute("aria-current", "true");
  });
});

describe("where the rows show", () => {
  it("the Improve all page, while it runs", async () => {
    fakeServer({ "GET /api/imports/40": () => ({ id: 40, kind: "import-improve", status: "running", source: "My Recipes.paprikarecipes", result: { total: 2, done: 1, improved: 1, unchanged: 0, failed: [], items: [{ title: "Chili", state: "improved", recipeId: 1 }, { title: "Stew", state: "checking", recipeId: 2 }] }, error: null, createdAt: "" }) });
    render(<BatchProgress job={40} />);
    const rows = within(await screen.findByRole("list", { name: "Recipes" })).getAllByRole("listitem");
    expect(rows[1]).toHaveTextContent("Asking your AI…");
  });

  it("the import window, while a file's recipes are added", async () => {
    let polls = 0;
    const running = { id: 31, kind: "import-file", status: "running", source: "My Recipes.paprikarecipes", result: { items: [{ title: "Chili", state: "added", recipeId: 4 }, { title: "Toast", state: "adding" }] }, error: null, createdAt: "" };
    fakeServer({
      "GET /api/ai/status": () => ({ ready: false, photos: false }),
      "POST /api/recipes/import/file": () => ({ status: 202, json: { ...running, status: "queued", result: null } }),
      "GET /api/imports/31": () => (++polls < 50 ? running : running),
    });
    const u = userEvent.setup();
    render(<ImportDialog onClose={() => {}} />);
    await u.click(screen.getByRole("tab", { name: "From a file" }));
    await u.upload(screen.getByLabelText("Recipe file"), new File([new Uint8Array([80, 75, 3, 4])], "My Recipes.paprikarecipes"));
    await u.click(screen.getByRole("button", { name: "Import" }));
    const rows = within(await screen.findByRole("list", { name: "Recipes" }, { timeout: 4000 })).getAllByRole("listitem");
    expect(rows[1]).toHaveTextContent("Adding…");
  });
});
