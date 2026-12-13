import { test, expect } from "@playwright/test";
import { mock } from "node:test";
import { sendEmail } from "../../src/server/sendEmail";

test("local email needs an explicit opt-in, including after a production build", async () => {
  const original = process.env;
  const transport = mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
  const check = async (env: NodeJS.ProcessEnv, expectedCalls: number) => {
    process.env = env;
    transport.mock.resetCalls();
    await sendEmail({ subject: "New Spot!", message: "Test Spot" });
    expect(transport.mock.callCount()).toBe(expectedCalls);
  };

  try {
    await check({ NODE_ENV: "development" }, 0);
    await check({ NODE_ENV: "production" }, 0);
    await check({ NODE_ENV: "development", EMAILS_ENABLED: "true" }, 1);
    await check({ NODE_ENV: "production", EMAILS_ENABLED: "true" }, 1);
    await check({ NODE_ENV: "test", EMAILS_ENABLED: "true" }, 0);
    await check({ NODE_ENV: "production", GITHUB_ACTIONS: "true", EMAILS_ENABLED: "true" }, 0);
    await check({ NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "preview" }, 0);
    await check({ NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production" }, 1);
    await check({ NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", EMAILS_ENABLED: "false" }, 0);
  } finally {
    process.env = original;
    transport.mock.restore();
  }
});
