import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setupTestApp, type TestApp } from "./helpers.js";

// Several links imported at once: each is its own import; once they're in, they're put together so
// they can be reviewed one by one or improved all at once, like a file's recipes
let t: TestApp;
beforeAll(async () => (t = await setupTestApp()));
afterAll(async () => t.close());
beforeEach(async () => {
  await t.reset();
  await t.login();
});

const ld = (name: string) => `<html><head><script type="application/ld+json">${JSON.stringify({ "@type": "Recipe", name, recipeIngredient: ["1 lb beef"], recipeInstructions: ["Cook it."] })}</script></head><body></body></html>`;
const link = async (path: string, name: string) => {
  t.web.pages[`https://food.test/${path}`] = { body: ld(name) };
  return (await t.api("POST", "/api/recipes/import", { url: `https://food.test/${path}` })).body.id as number;
};

describe("putting finished imports together", () => {
  it("gives one import holding their recipes, in the order given", async () => {
    const a = await link("chili", "Chili");
    const b = await link("stew", "Stew");
    await t.app.jobs.drain();
    const ids = [(await t.api("GET", `/api/imports/${a}`)).body.result.recipeId, (await t.api("GET", `/api/imports/${b}`)).body.result.recipeId];
    const res = await t.api("POST", "/api/imports/together", { jobs: [b, a] });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ kind: "import-group", status: "done", source: "2 links", result: { recipeIds: [ids[1], ids[0]], imported: 2 } });
    expect((await t.api("GET", `/api/imports/${res.body.id}`)).body.result.recipeIds).toEqual([ids[1], ids[0]]);
  });

  it("leaves out ones that failed or were already saved", async () => {
    const a = await link("chili", "Chili");
    const gone = (await t.api("POST", "/api/recipes/import", { url: "https://food.test/missing" })).body.id;
    await t.app.jobs.drain();
    const again = (await t.api("POST", "/api/recipes/import", { url: "https://food.test/chili" })).body.id;
    await t.app.jobs.drain();
    const res = await t.api("POST", "/api/imports/together", { jobs: [a, gone, again] });
    expect(res.body.result.recipeIds).toHaveLength(1);
  });

  it("the group can be improved all at once like a file", async () => {
    await t.api("PUT", "/api/settings/ai", { services: [{ provider: "openai", model: "tiny", apiKey: "k" }], maxPerRun: 50 });
    await t.api("PUT", "/api/settings/features", { aiEnhance: true });
    const a = await link("chili", "Chili");
    await t.app.jobs.drain();
    const group = (await t.api("POST", "/api/imports/together", { jobs: [a] })).body.id;
    const res = await t.api("POST", `/api/imports/${group}/improve`);
    expect(res.status).toBe(202);
    expect(res.body.kind).toBe("import-improve");
  });

  it("refuses imports still running, other kinds of job, or none at all", async () => {
    const a = await link("chili", "Chili");
    expect((await t.api("POST", "/api/imports/together", { jobs: [a] })).status).toBe(409); // not finished
    await t.app.jobs.drain();
    expect((await t.api("POST", "/api/imports/together", { jobs: [] })).status).toBe(400);
    expect((await t.api("POST", "/api/imports/together", { jobs: [999999] })).status).toBe(404);
  });
});
