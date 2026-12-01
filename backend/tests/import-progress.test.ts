import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { gzipSync, strToU8, zipSync } from "fflate";
import { setupTestApp, type TestApp } from "./helpers.js";

// The import window shows each step of an import as it happens, and what was found along the way.
// A batch (a file, or Improve all) says where each of its recipes is.
let t: TestApp;
beforeAll(async () => (t = await setupTestApp()));
afterAll(async () => t.close());
beforeEach(async () => {
  await t.reset();
  await t.login();
});

const ld = (r: object) => `<html><head><meta property="og:site_name" content="Budget Bytes"><script type="application/ld+json">${JSON.stringify({ "@type": "Recipe", ...r })}</script></head><body></body></html>`;
const chicken = { name: "Lemon Herb Chicken", recipeIngredient: ["One pound of chicken thighs", "2 tbsp olive oil", "1 lemon"], recipeInstructions: ["Season.", "Sear.", "Serve."], recipeYield: "4", totalTime: "PT35M" };
const reply = (obj: object) => ({ status: 200, json: { choices: [{ message: { content: JSON.stringify(obj) } }] } });
const aiOn = async () => {
  await t.api("PUT", "/api/settings/ai", { services: [{ provider: "openai", model: "tiny", apiKey: "k" }], maxPerRun: 50 });
  await t.api("PUT", "/api/settings/features", { autoNutrition: false, aiEnhance: false });
};
const start = async (body: object) => (await t.api("POST", "/api/recipes/import", body)).body.id as number;
const job = async (id: number) => (await t.api("GET", `/api/imports/${id}`)).body;
const until = async (id: number, ok: (j: any) => boolean) => {
  for (let i = 0; i < 200; i++) {
    const j = await job(id);
    if (ok(j)) return j;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("timed out waiting for the import");
};

describe("a single import's steps", () => {
  it("a finished link says what was found: source, how it was read, servings, time, counts, photo", async () => {
    t.web.pages["https://www.budgetbytes.com/lemon-chicken"] = { body: ld(chicken) };
    const id = await start({ url: "https://www.budgetbytes.com/lemon-chicken" });
    await t.app.jobs.drain();
    expect((await job(id)).result.found).toEqual({ source: "Budget Bytes", how: "schema.org", servings: 4, minutes: 35, ingredients: 3, steps: 3, photo: false });
  });

  it("a page that can't be opened fails on the first step", async () => {
    const id = await start({ url: "https://nowhere.test/gone" });
    await t.app.jobs.drain();
    const j = await job(id);
    expect(j.status).toBe("failed");
    expect(j.result).toMatchObject({ stage: "open" });
  });

  it("a page with no recipe fails on Find the recipe, with the site named", async () => {
    t.web.pages["https://example.test/about"] = { body: "<html><head><title>About us</title></head><body><p>We like food.</p></body></html>" };
    const id = await start({ url: "https://example.test/about" });
    await t.app.jobs.drain();
    const j = await job(id);
    expect(j.status).toBe("failed");
    expect(j.result).toMatchObject({ stage: "find", found: { source: "example.test" } });
  });

  it("while the AI reads the page, the step is Find the recipe and the found facts appear when it's read", async () => {
    await aiOn();
    t.web.pages["https://example.test/soup"] = { body: "<html><body><h1>Soup</h1><p>One onion. Simmer it.</p></body></html>" };
    let answer!: () => void;
    t.ai.respond = () => new Promise((r) => (answer = () => r(reply({ isRecipe: true, title: "Soup", ingredients: ["1 onion", "4 cups stock"], steps: ["Simmer."], servings: 2 }))));
    const id = await start({ url: "https://example.test/soup" });
    const reading = await until(id, (j) => j.result?.stage === "find" && t.ai.calls.length > 0);
    expect(reading.status).toBe("running");
    expect(reading.result.found).toMatchObject({ source: "example.test" });
    answer();
    await t.app.jobs.drain();
    expect((await job(id)).result.found).toMatchObject({ how: "ai", ingredients: 2, steps: 1, servings: 2 });
  });

  it("pasted text has its steps too (no page to open)", async () => {
    const id = await start({ text: "Toast\nServes 1\n\nIngredients\n2 slices bread\n\nInstructions\nToast it." });
    await t.app.jobs.drain();
    expect((await job(id)).result.found).toMatchObject({ how: "text", ingredients: 1, steps: 1, servings: 1 });
  });

  it("single imports running now show in the background pill's list", async () => {
    await aiOn();
    t.web.pages["https://example.test/stew"] = { body: "<html><body><h1>Stew</h1><p>Beef. Simmer.</p></body></html>" };
    let answer!: () => void;
    t.ai.respond = () => new Promise((r) => (answer = () => r(reply({ isRecipe: true, title: "Stew", ingredients: ["1 lb beef"], steps: ["Simmer."] }))));
    const id = await start({ url: "https://example.test/stew" });
    await until(id, () => t.ai.calls.length > 0);
    expect((await t.api("GET", "/api/imports/active")).body.map((j: any) => j.id)).toContain(id);
    answer();
    await t.app.jobs.drain();
    expect((await t.api("GET", "/api/imports/active")).body.map((j: any) => j.id)).not.toContain(id);
  });
});

describe("a batch's recipes, one row each", () => {
  const paprika = (names: string[]) => Buffer.from(zipSync(Object.fromEntries(names.map((name, i) => [`${i}.paprikarecipe`, gzipSync(strToU8(JSON.stringify({ name, ingredients: "1 lb beef", directions: "Cook it.", categories: [] })))]))));
  const upload = (name: string, file: Buffer) => {
    const b = "----recipehub";
    const payload = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), file, Buffer.from(`\r\n--${b}--\r\n`)]);
    return t.app.inject({ method: "POST", url: "/api/recipes/import/file", payload, headers: { authorization: `Bearer ${t.getToken()}`, "content-type": `multipart/form-data; boundary=${b}` } });
  };

  it("a file import lists each recipe as added or already there", async () => {
    const first = await upload("Mine.paprikarecipes", paprika(["Chili"]));
    await t.app.jobs.drain();
    const r = await upload("Mine.paprikarecipes", paprika(["Chili", "Toast"]));
    await t.app.jobs.drain();
    expect(first.statusCode).toBe(202);
    expect((await job(r.json().id)).result.items).toEqual([
      { title: "Chili", state: "skipped" },
      { title: "Toast", state: "added", recipeId: expect.any(Number) },
    ]);
  });

  it("Improve all lists each recipe as improved, unchanged or failed", async () => {
    await aiOn();
    await t.api("PUT", "/api/settings/features", { aiEnhance: true });
    const r = await upload("Mine.paprikarecipes", paprika(["Chili", "Stew", "Toast"]));
    await t.app.jobs.drain();
    const ids = (await job(r.json().id)).result.recipeIds as number[];
    t.ai.respond = (_u, body) => {
      const text = String(body.messages[1].content);
      if (text.includes("Toast")) return { status: 500, json: { error: { message: "down" } } };
      if (text.includes("Stew")) return reply({ steps: ["Cook it."], ingredients: ["1 lb beef"], categories: [], tags: [] });
      return reply({ steps: ["Cook it for 20 minutes."], stepChanges: ["Added a time."], ingredients: ["1 lb beef"], categories: [], tags: [] });
    };
    const started = await t.api("POST", `/api/imports/${r.json().id}/improve`);
    await t.app.jobs.drain();
    const items = (await job(started.body.id)).result.items;
    expect(items.map((i: any) => [i.title, i.state])).toEqual([
      ["Chili", "improved"],
      ["Stew", "unchanged"],
      ["Toast", "failed"],
    ]);
    expect(items.map((i: any) => i.recipeId)).toEqual(ids);
  });
});
