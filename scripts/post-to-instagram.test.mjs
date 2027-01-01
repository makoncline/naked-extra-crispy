import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

for (const [scenario, status, message] of [
  ["login", 1, "Login failed"],
  ["record", 1, "could not record"],
  ["empty", 0, "No ratings to publish"],
  ["success", 0, "Published and recorded rating"],
]) {
  test(`Instagram job reports ${scenario}`, () => {
    const run = spawnSync(process.execPath, ["--experimental-test-module-mocks", "-e", `
      const { mock } = require("node:test");
      const scenario = process.env.SCENARIO;
      mock.module("cross-fetch", { defaultExport: async url => {
        if (url.includes("/next-post")) return Response.json(scenario === "empty" ? null : {
          id: "wing", name: "Tavern", city: "Denver", state: "CO", lat: 1, lng: 2,
          caption: "Wings", images: { main: "photo", drum: null, flat: null }
        });
        if (url === "photo") return new Response("image");
        if (url.includes("/posted")) return Response.json({ success: scenario !== "record" });
        throw new Error("Unexpected URL");
      }});
      mock.module("instagram-private-api", { namedExports: {
        IgApiClient: class {
          state = { generateDevice() {} };
          simulate = { preLoginFlow() {}, postLoginFlow() {} };
          account = { login() { if (scenario === "login") throw new Error("Login failed"); } };
          search = { location: () => [] };
          publish = { photo() { console.log("Photo sent"); } };
        }
      }});
      require("./dist/post-to-instagram.js");
    `], {
      cwd: import.meta.dirname,
      encoding: "utf8",
      env: { NODE_ENV: "test", IG_USERNAME: "test", IG_PASSWORD: "test",
        NAKEDEXTRACRISPY_AUTH_KEY: "test", SCENARIO: scenario },
    });
    assert.equal(run.status, status, run.stderr);
    assert.ok((run.stdout + run.stderr).includes(message), run.stderr);
    assert.equal(run.stdout.includes("Photo sent"), ["record", "success"].includes(scenario));
  });
}
