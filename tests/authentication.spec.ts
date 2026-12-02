import { test, expect } from "@playwright/test";

test("company sign-in has accessible credentials and account help", async ({
  page,
}) => {
  await page.goto("/sign-in");
  const form = page.getByRole("form", { name: "Company account sign in" });
  await expect(form.getByLabel("Work email")).toBeVisible();
  const password = form.getByLabel("Password", { exact: true });
  await expect(password).toHaveAttribute("type", "password");
  await password.fill("visibility-check-only");
  await form
    .getByRole("button", { name: "Show password", exact: true })
    .click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("visibility-check-only");
  await form
    .getByRole("button", { name: "Hide password", exact: true })
    .click();
  await expect(password).toHaveAttribute("type", "password");
  await expect(
    form.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Need help signing in?" }).click();
  await expect(page.getByRole("status")).toContainText("Contact HR");
  await expect(page.getByText("Explore the local demo")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Sofia|Jamie|Avery|Riley|Noah/ }),
  ).toHaveCount(0);
});

test("a browser demo identity cannot enter the authenticated portal", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("home-offer-hr-demo-session", "sofia");
  });
  await page.goto("/portal");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(
    page.getByRole("form", { name: "Company account sign in" }),
  ).toBeVisible();
});

test("unsigned visitors cannot enter the authenticated portal", async ({
  page,
}) => {
  await page.goto("/portal");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("old workspace and invitation links cannot open fictional workflows", async ({
  page,
}) => {
  await page.goto("/workspace/home");
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/invitation");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("live modules, exports and private downloads require a verified session", async ({
  page,
}) => {
  for (const path of [
    "/portal/invitations",
    "/portal/time-off",
    "/portal/recruiting",
    "/portal/reports",
    "/portal/settings",
    "/portal/notifications",
    "/portal/people/00000000-0000-4000-8000-000000000001/photo",
    "/portal/export",
    "/portal/documents/00000000-0000-4000-8000-000000000001/download",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in$/);
  }
});

test("password recovery is available and a new password requires a verified session", async ({
  page,
}) => {
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(
    page.getByRole("heading", { name: "Reset your password" }),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Work email" })).toBeVisible();
  await page.goto("/account/password");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("invalid account-link types cannot redirect to an external destination", async ({
  page,
}) => {
  await page.goto(
    "/auth/confirm?type=signup&token_hash=invalid&next=https://example.invalid",
  );
  await expect(page).toHaveURL(/\/auth\/link-error$/);
  await expect(
    page.getByRole("heading", { name: "This account link is unavailable" }),
  ).toBeVisible();
});
