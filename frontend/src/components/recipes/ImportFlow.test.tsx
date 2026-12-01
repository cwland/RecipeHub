import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ImportDialog from "./ImportDialog";
import { fakeServer } from "../../test/fakeServer";

// Adding a recipe: five tiles to pick how it's coming in; once Import is pressed the window shows
// only the import; several links can go in at once, each with its own row
const job = (id: number, over: Record<string, unknown> = {}) => ({ id, kind: "import-url", status: "running", source: "https://www.budgetbytes.com/lemon-chicken", result: null, error: null, createdAt: "", ...over });
const aiOn = { "GET /api/ai/status": () => ({ ready: true, photos: true, enhance: true }) };
afterEach(() => (window.location.hash = "#/recipes"));
const nameOf = (t: HTMLElement) => t.querySelector("[data-name]")?.textContent;

describe("the start: where's the recipe coming from?", () => {
  it("five tiles, each opening its own box; Photo only when your AI can read photos", async () => {
    fakeServer(aiOn);
    const u = userEvent.setup();
    render(<ImportDialog onClose={() => {}} />);
    const tiles = screen.getByRole("tablist", { name: "Where's the recipe coming from?" });
    await waitFor(() => expect(within(tiles).getAllByRole("tab").map(nameOf)).toEqual(["Link", "Paste text", "Photo", "File", "Type it in"]));
    expect(within(tiles).getByRole("tab", { name: "Link" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Recipe page, blog post or video")).toBeInTheDocument();
    await u.click(within(tiles).getByRole("tab", { name: "File" }));
    expect(screen.getByLabelText("Recipe file")).toBeInTheDocument();
    expect(screen.queryByLabelText("Recipe page, blog post or video")).toBeNull();
  });

  it("without photo reading there are four tiles", async () => {
    fakeServer({ "GET /api/ai/status": () => ({ ready: true, photos: false, enhance: true }) });
    render(<ImportDialog onClose={() => {}} />);
    await waitFor(() => expect(screen.getAllByRole("tab").map(nameOf)).toEqual(["Link", "Paste text", "File", "Type it in"]));
  });

  it("Type it in: name it, and Start typing opens a blank recipe with that name", async () => {
    fakeServer(aiOn);
    const onClose = vi.fn();
    const u = userEvent.setup();
    render(<ImportDialog onClose={onClose} />);
    await u.click(screen.getByRole("tab", { name: "Type it in" }));
    await u.type(screen.getByLabelText("What's it called?"), "Pot Roast");
    await u.click(screen.getByRole("button", { name: "Start typing" }));
    expect(window.location.hash).toBe("#/recipes/new?title=Pot%20Roast");
    expect(onClose).toHaveBeenCalled();
  });

  it("a link to a recipe site is recognised before importing", async () => {
    fakeServer(aiOn);
    const u = userEvent.setup();
    render(<ImportDialog onClose={() => {}} />);
    await u.type(screen.getByLabelText("Recipe page, blog post or video"), "https://www.budgetbytes.com/lemon-chicken");
    expect(screen.getByText("Link to budgetbytes.com")).toBeInTheDocument();
  });
});

describe("after Import: the window shows only the import", () => {
  const importLink = async (routes: Record<string, unknown>) => {
    fakeServer({ ...aiOn, "POST /api/recipes/import": () => ({ status: 202, json: job(52, { status: "queued" }) }), ...routes });
    const u = userEvent.setup();
    render(<ImportDialog onClose={() => {}} />);
    await u.type(screen.getByLabelText("Recipe page, blog post or video"), "https://www.budgetbytes.com/lemon-chicken");
    await u.click(screen.getByRole("button", { name: "Import" }));
    return u;
  };

  it("the tiles and the form are gone, the title says it's importing, and what's being imported is shown", async () => {
    await importLink({ "GET /api/imports/52": () => job(52, { result: { stage: "find" } }) });
    const dlg = await screen.findByRole("dialog", { name: "Importing your recipe" });
    expect(within(dlg).queryByRole("tablist")).toBeNull();
    expect(within(dlg).queryByLabelText("Recipe page, blog post or video")).toBeNull();
    expect(within(dlg).getByText("From a link")).toBeInTheDocument();
    expect(within(dlg).getByText("https://www.budgetbytes.com/lemon-chicken")).toBeInTheDocument();
    expect(within(dlg).getByRole("list", { name: "Import steps" })).toBeInTheDocument();
  });

  it("when it fails, Change what you're importing goes back with the link still there", async () => {
    const u = await importLink({ "GET /api/imports/52": () => job(52, { status: "failed", error: "No recipe was found on that page.", result: { stage: "find" } }) });
    await u.click(await screen.findByRole("button", { name: "Change what you're importing" }, { timeout: 4000 }));
    expect(screen.getByRole("dialog", { name: "Add a recipe" })).toBeInTheDocument();
    expect(screen.getByLabelText("Recipe page, blog post or video")).toHaveValue("https://www.budgetbytes.com/lemon-chicken");
  });

  it("a site that kept the recipe from us: Paste the recipe goes back to the Paste text box", async () => {
    const u = await importLink({ "GET /api/imports/52": () => job(52, { status: "failed", error: "Blocked.", result: { stage: "open", blocked: { reason: "captcha", url: "https://www.budgetbytes.com/lemon-chicken" }, savedCopies: [] } }) });
    await u.click(await screen.findByRole("button", { name: "Paste the recipe" }, { timeout: 4000 }));
    expect(screen.getByRole("tab", { name: "Paste text" })).toHaveAttribute("aria-selected", "true");
  });
});

describe("several links at once", () => {
  it("Add another link makes a list, and pasting several links at once fills it", async () => {
    fakeServer(aiOn);
    const u = userEvent.setup();
    render(<ImportDialog onClose={() => {}} />);
    const field = screen.getByLabelText("Recipe page, blog post or video");
    await u.click(field);
    await u.paste("https://a.test/chili\nhttps://b.test/stew https://c.test/soup");
    const list = screen.getByRole("list", { name: "Links to import" });
    expect(within(list).getAllByRole("listitem").map((l) => l.textContent)).toEqual([expect.stringContaining("a.test"), expect.stringContaining("b.test"), expect.stringContaining("c.test")]);
    expect(screen.getByRole("button", { name: "Import 3 recipes" })).toBeInTheDocument();
    await u.click(within(list).getByRole("button", { name: "Remove c.test" }));
    expect(screen.getByRole("button", { name: "Import 2 recipes" })).toBeInTheDocument();
  });

  it("each link is its own import with its own row; when they're all in, review them or improve them all", async () => {
    let n = 60;
    const done: Record<number, boolean> = {};
    const server = fakeServer({
      ...aiOn,
      "POST /api/recipes/import": (b: { url: string }) => ({ status: 202, json: job(++n, { status: "queued", source: b.url }) }),
      "GET /api/imports/61": () => (done[61] ? job(61, { status: "done", source: "https://a.test/chili", result: { recipeId: 5, title: "Chili", found: { servings: 4, minutes: 35 } } }) : job(61, { source: "https://a.test/chili", result: { stage: "tidy" } })),
      "GET /api/imports/62": () => (done[62] ? job(62, { status: "done", source: "https://b.test/stew", result: { recipeId: 6, title: "Stew" } }) : job(62, { status: "queued", source: "https://b.test/stew" })),
      "POST /api/imports/together": () => ({ id: 70, kind: "import-group", status: "done", source: "2 links", result: { recipeIds: [5, 6], imported: 2 }, error: null, createdAt: "" }),
    });
    const u = userEvent.setup();
    render(<ImportDialog onClose={() => {}} />);
    await u.click(screen.getByLabelText("Recipe page, blog post or video"));
    await u.paste("https://a.test/chili\nhttps://b.test/stew");
    await u.click(screen.getByRole("button", { name: "Import 2 recipes" }));
    const dlg = await screen.findByRole("dialog", { name: "Importing 2 recipes" });
    const rows = within(await within(dlg).findByRole("list", { name: "Recipes" })).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    await waitFor(() => expect(rows[0]).toHaveTextContent("Tidying ingredients…"), { timeout: 4000 });
    expect(rows[1]).toHaveTextContent("Waiting");
    expect(server.writes().filter((w) => w.path === "/api/recipes/import").map((w) => (w.body as { url: string }).url)).toEqual(["https://a.test/chili", "https://b.test/stew"]);
    done[61] = done[62] = true;
    await waitFor(() => expect(within(dlg).getByRole("progressbar", { name: "Recipes finished" })).toHaveAttribute("aria-valuenow", "2"), { timeout: 4000 });
    expect(within(dlg).getAllByRole("listitem")[0]).toHaveTextContent("Imported · serves 4 · 35 min");
    expect(within(dlg).getByRole("link", { name: "Open Chili" })).toHaveAttribute("href", "#/recipes/5");
    await u.click(within(dlg).getByRole("button", { name: "Review each with AI" }));
    await waitFor(() => expect(window.location.hash).toBe("#/recipes/review/70"));
    expect(server.writes().find((w) => w.path === "/api/imports/together")!.body).toEqual({ jobs: [61, 62] });
  });

  it("a link that couldn't be read says why in its row, with Try again", async () => {
    fakeServer({
      ...aiOn,
      "POST /api/recipes/import": (b: { url: string }) => ({ status: 202, json: job(b.url.includes("a.test") ? 61 : 62, { status: "queued", source: b.url }) }),
      "GET /api/imports/61": () => job(61, { status: "failed", source: "https://a.test/chili", error: "No recipe was found on that page.", result: { stage: "find" } }),
      "GET /api/imports/62": () => job(62, { status: "done", source: "https://b.test/stew", result: { recipeId: 6, title: "Stew" } }),
    });
    const u = userEvent.setup();
    render(<ImportDialog onClose={() => {}} />);
    await u.click(screen.getByLabelText("Recipe page, blog post or video"));
    await u.paste("https://a.test/chili https://b.test/stew");
    await u.click(screen.getByRole("button", { name: "Import 2 recipes" }));
    const rows = await screen.findByRole("list", { name: "Recipes" });
    await waitFor(() => expect(within(rows).getAllByRole("listitem")[0]).toHaveTextContent("No recipe was found on that page."), { timeout: 4000 });
    expect(within(rows).getByRole("button", { name: "Try a.test again" })).toBeInTheDocument();
  });
});
