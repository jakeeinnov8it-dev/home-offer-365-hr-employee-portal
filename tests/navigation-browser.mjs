import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import { performance } from "node:perf_hooks";
import { chromium } from "@playwright/test";
import nextEnv from "@next/env";

// Requires npm run build. Isolated production server; no hosted requests/users.
const app = fileURLToPath(new URL("..", import.meta.url));
nextEnv.loadEnvConfig(app);
const supabaseUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
assert.ok(
  supabaseUrl.hostname.endsWith(".supabase.co"),
  "This fixture supports a hosted-style Supabase URL only",
);
assert.ok(
  readFileSync(new URL("../.next/BUILD_ID", import.meta.url), "utf8").trim(),
  "Build the app first",
);
const preload = fileURLToPath(
  new URL("./helpers/navigation-fixture.cjs", import.meta.url),
);
const port = 3115;
const origin = `http://127.0.0.1:${port}`;
const server = spawn(
  process.execPath,
  [
    "--require",
    preload,
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  {
    cwd: app,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  },
);
let logs = "";
server.stdout.on("data", (chunk) => {
  logs = (logs + chunk).slice(-16000);
});
server.stderr.on("data", (chunk) => {
  logs = (logs + chunk).slice(-16000);
});
let browser;
const failures = [];
const timings = [];
const roles = ["employee", "manager", "recruiter", "hr", "admin"];
function cookie(role, failure) {
  const id = `00000000-0000-4000-8000-00000000000${roles.indexOf(role) + 1}`;
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  // HS256 deliberately forces SDK getClaims through the isolated /user fixture.
  const jwt = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: id, exp, iat: exp - 3600, aud: "authenticated", role: "authenticated", fixture_failure: failure })}.${Buffer.from("isolated-browser-test-signature").toString("base64url")}`;
  return {
    name: `sb-${supabaseUrl.hostname.split(".")[0]}-auth-token`,
    value: `base64-${encode({ access_token: jwt, refresh_token: "isolated-unused-refresh", expires_in: 3600, expires_at: exp, token_type: "bearer", user: { id, aud: "authenticated", role: "authenticated" } })}`,
    url: origin,
    sameSite: "Lax",
  };
}
async function signIn(page, role) {
  await page.goto(`${origin}/sign-in`);
  const form = page.getByRole("form", { name: "Company account sign in" });
  await form.getByLabel("Work email").fill(`${role}@fixture.invalid`);
  await form
    .getByLabel("Password", { exact: true })
    .fill("isolated-fixture-password");
  await form.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "You signed in successfully." })
    .waitFor();
  await page.waitForURL(`${origin}/portal`);
}
try {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) throw Error(`Fixture server exited: ${logs}`);
    try {
      if ((await fetch(`${origin}/sign-in`)).ok) break;
    } catch {
      /* Starting. */
    }
    if (attempt === 99) throw Error("Fixture server did not start");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const role of roles) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => failures.push(`${role}: ${error.message}`));
    // Browser-side Supabase access must not reach the hosted service either.
    await context.route("https://*.supabase.co/**", (route) => route.abort());
    await signIn(page, role);
    await page.getByRole("heading", { level: 1 }).waitFor();
    assert.ok(
      !page.url().includes("sign-in"),
      `${role} was unexpectedly signed out`,
    );
    const sidebar = page.getByRole("complementary", {
      name: "Main navigation",
    });
    await sidebar
      .getByRole("link", {
        name: "Home",
        exact: true,
      })
      .waitFor();
    const paths = await sidebar.locator("nav a").evaluateAll((nodes) =>
      nodes.map((node) => ({
        href: node.getAttribute("href"),
        label: node.textContent.trim(),
      })),
    );
    assert.ok(
      paths.some(
        (entry) =>
          entry.href === "/portal/internal-jobs" && entry.label === "Jobs",
      ),
    );
    for (const section of ["people", "search"])
      assert.equal(
        paths.some((entry) => entry.href === `/portal/${section}`),
        role !== "employee",
        `${role}/${section} navigation`,
      );
    assert.equal(
      paths.some((entry) => entry.href === "/portal/reports"),
      role === "hr" || role === "admin",
    );
    assert.equal(
      paths.some((entry) => entry.href === "/portal/recruiting"),
      ["recruiter", "hr", "admin"].includes(role),
    );
    for (let round = 0; round < 2; round++) {
      for (const { href } of paths) {
        const start = performance.now();
        await sidebar.locator(`nav a[href="${href}"]`).click();
        await page.waitForURL(`${origin}${href}`);
        await page.locator("#main-content h1:visible").first().waitFor();
        await page
          .locator("#main-content .module-loading:visible")
          .waitFor({ state: "hidden" });
        assert.ok(
          !page.url().includes("sign-in"),
          `${role} ${href} signed out`,
        );
        assert.equal(
          await page
            .getByText("We could not load your workspace", { exact: true })
            .count(),
          0,
          `${role} ${href} failed`,
        );
        if (href === "/portal/onboarding") {
          for (const key of [
            "onboarding_templates",
            "onboarding_template_tasks",
          ])
            assert.equal(
              await page.locator(`#records-${key}`).count(),
              ["hr", "admin"].includes(role) ? 1 : 0,
              `${role}/${key}`,
            );
        }
        timings.push({
          role,
          href,
          round: round + 1,
          ms: Math.round(performance.now() - start),
        });
      }
    }
    const denied =
      role === "employee" || role === "manager"
        ? ["reports", "invitations", "recruiting"]
        : role === "recruiter"
          ? ["reports", "invitations"]
          : [];
    for (const section of denied) {
      await page.goto(`${origin}/portal/${section}`);
      await page
        .getByRole("heading", { name: "This page is restricted" })
        .waitFor();
      assert.ok(!page.url().includes("sign-in"));
      assert.equal(await page.locator(".live-actions form").count(), 0);
    }
    await page.goto(`${origin}/account/password`);
    await page.getByRole("heading", { name: "Choose your password" }).waitFor();
    await page.goto(`${origin}/portal/updates`);
    await page
      .getByRole("heading", { name: "Your updates, in one place" })
      .waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page
      .getByRole("button", { name: "Open navigation", exact: true })
      .click();
    const drawer = page.getByRole("dialog", {
      name: "Workspace navigation",
      exact: true,
    });
    await drawer.getByRole("link", { name: "Onboarding", exact: true }).click();
    await page.waitForURL(`${origin}/portal/onboarding`);
    await drawer.waitFor({ state: "hidden" });
    await page
      .getByRole("button", { name: "Open navigation", exact: true })
      .click();
    await drawer.getByRole("button", { name: "Sign out", exact: true }).click();
    await page
      .getByRole("status")
      .filter({ hasText: "You signed out successfully." })
      .waitFor();
    await page.waitForURL(`${origin}/sign-in`);
    await page.goto(`${origin}/portal`);
    await page.waitForURL(`${origin}/sign-in`);
    // Reuse this browser after sign-out to catch stale cross-account pages.
    if (role === "employee") {
      await signIn(page, "admin");
      await page.goto(`${origin}/portal/reports`);
      await page
        .getByRole("heading", { name: "Turn people data into clarity" })
        .waitFor();
      await page
        .getByRole("link", {
          name: "Account settings for Fixture admin, Admin",
        })
        .waitFor();
    }
    await context.close();
    console.log(
      `${role}: sidebar first/repeat visits, role restrictions and password screen passed`,
    );
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  await context.route("https://*.supabase.co/**", (route) => route.abort());
  await context.addCookies([cookie("admin", "temporary")]);
  await page.goto(`${origin}/portal/reports`);
  await page
    .getByRole("heading", { name: "We could not load your workspace" })
    .waitFor();
  await page.getByRole("button", { name: "Try again", exact: true }).waitFor();
  assert.ok(!page.url().includes("sign-in"));
  await context.addCookies([cookie("admin")]);
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await page
    .getByRole("heading", { name: "Turn people data into clarity" })
    .waitFor();
  await context.addCookies([cookie("admin", "revoked")]);
  await page.goto(`${origin}/portal/reports`);
  await page.waitForURL(`${origin}/sign-in`);
  await context.close();
  assert.deepEqual(failures, []);
  const first = timings
    .filter((entry) => entry.round === 1)
    .map((entry) => entry.ms)
    .sort((a, b) => a - b);
  const repeat = timings
    .filter((entry) => entry.round === 2)
    .map((entry) => entry.ms)
    .sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      navigations: timings.length,
      firstMedianMs: first[Math.floor(first.length / 2)],
      repeatMedianMs: repeat[Math.floor(repeat.length / 2)],
      temporaryFailureRetry: "passed",
      revokedSessionRedirect: "passed",
      scope:
        "Isolated local fixtures; these are not hosted Supabase latency measurements",
    }),
  );
} catch (error) {
  console.error(error);
  console.error(logs.replace(/sb-[\w-]+-auth-token[^\s]*/g, "[redacted]"));
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
  await Promise.race([
    once(server, "exit"),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
}
