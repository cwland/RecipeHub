import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ImportDialog from "./ImportDialog";
import { BackgroundPill } from "../BackgroundPill";
import { fakeServer } from "../../test/fakeServer";

// The import window while a link (or text, or a photo) is being imported: each step, what it's doing
// now, and what's been found so far, instead of a line with a spinner
const job = (over: Record<string, unknown>) => ({ id: 52, kind: "import-url", status: "running", source: "https://www.budgetbytes.com/lemon-chicken", result: null, error: null, createdAt: "2026-11-30T22:00:00Z", ...over });
const routes = (poll: () => unknown, more: Record<string, unknown> = {}) => ({
  "GET /api/ai/status": () => ({ ready: true, photos: true, enhance: true }),
  "POST /api/recipes/import": () => ({ status: 202, json: job({ status: "queued" }) }),
  "GET /api/imports/52": poll,
  ...more,
});
const importLink = async () => {
  const u = userEvent.setup();
  render(<ImportDialog onClose={() => {}} />);
  await u.type(screen.getByLabelText("Recipe page, blog post or video"), "https://www.budgetbytes.com/lemon-chicken");
  await u.click(screen.getByRole("button", { name: "Import" }));
  return u;
};

afterEach(() => (window.location.hash = "#/recipes"));

describe("the steps of an import", () => {
  it("shows each step, which are done and which is going on, and says what it's doing", async () => {
    fakeServer(routes(() => job({ result: { stage: "find", found: { source: "Budget Bytes" } } })));
    await importLink();
    const steps = await screen.findByRole("list", { name: "Import steps" }, { timeout: 4000 });
    await waitFor(() => expect(within(steps).getByText("Find the recipe").closest("li")).toHaveAttribute("aria-current", "step"), { timeout: 4000 });
    expect(within(steps).getByText("Open the page").closest("li")).toHaveAttribute("data-state", "done");
    expect(within(steps).getByText("Save to your recipes").closest("li")).toHaveAttribute("data-state", "todo");
    expect(screen.getByRole("status", { name: "Now" })).toHaveTextContent("Finding the recipe");
  });

  it("what's been found fills in as it's learned; the rest wait", async () => {
    fakeServer(routes(() => job({ result: { stage: "tidy", found: { source: "Budget Bytes", how: "schema.org", servings: 4, minutes: 35, ingredients: 9, steps: 6 } } })));
    await importLink();
    const found = await screen.findByRole("list", { name: "Found so far" }, { timeout: 4000 });
    await waitFor(() => expect(within(found).getByText("Serves").closest("li")).toHaveTextContent("4"));
    expect(within(found).getByText("Read with").closest("li")).toHaveTextContent("The site's recipe data");
    expect(within(found).getByText("Time").closest("li")).toHaveTextContent("35 min");
  });

  it("before anything is known, the facts are blank, not guessed", async () => {
    fakeServer(routes(() => job({ result: { stage: "open" } })));
    await importLink();
    const found = await screen.findByRole("list", { name: "Found so far" }, { timeout: 4000 });
    expect(within(found).getByText("Source").closest("li")).toHaveAttribute("data-known", "false");
  });

  it("a failed import marks the step it stopped on, with the reason and Try again", async () => {
    fakeServer(routes(() => job({ status: "failed", error: "No recipe was found on that page.", result: { stage: "find", found: { source: "example.test" } } })));
    await importLink();
    const steps = await screen.findByRole("list", { name: "Import steps" }, { timeout: 4000 });
    await waitFor(() => expect(within(steps).getByText("Find the recipe").closest("li")).toHaveAttribute("data-state", "failed"), { timeout: 4000 });
    expect(screen.getByRole("alert")).toHaveTextContent("No recipe was found on that page.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("Keep going in the background closes the window; the pill at the top follows it", async () => {
    fakeServer(routes(() => job({ result: { stage: "find" } }), { "GET /api/imports/active": () => [job({ result: { stage: "find" } })] }));
    const onClose = vi.fn();
    const u = userEvent.setup();
    render(
      <>
        <BackgroundPill />
        <ImportDialog onClose={onClose} />
      </>,
    );
    await u.type(screen.getByLabelText("Recipe page, blog post or video"), "https://www.budgetbytes.com/lemon-chicken");
    await u.click(screen.getByRole("button", { name: "Import" }));
    // while the window shows it, the pill doesn't
    await screen.findByRole("list", { name: "Import steps" }, { timeout: 4000 });
    expect(screen.queryByRole("status", { name: "In the background" })).toBeNull();
    await u.click(screen.getByRole("button", { name: "Keep going in the background" }));
    expect(onClose).toHaveBeenCalled();
    expect(await screen.findByRole("status", { name: "In the background" })).toHaveTextContent("Importing budgetbytes.com…");
  });

  it("finished: every step turns done, then the recipe opens", async () => {
    let polls = 0;
    fakeServer(routes(() => (++polls < 2 ? job({ result: { stage: "find" } }) : job({ status: "done", result: { recipeId: 5, title: "Lemon Chicken" } }))));
    await importLink();
    await waitFor(() => expect(window.location.hash).toBe("#/recipes/5?imported=1"), { timeout: 4000 });
  });
});
