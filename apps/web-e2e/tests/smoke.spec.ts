import { expect, test } from "@playwright/test";

test("home page renders the Gatekeeper overview", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("link", { name: /Gatekeeper/i })).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: /Gatekeeper/i,
    }),
  ).toBeVisible();
  await expect(
    page.getByText(/API-first authorization for teams/i),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /Open console/i })).toBeVisible();
  await expect(page.getByText(/Decision pipeline/i)).toBeVisible();

  await expect(
    page.getByRole("link", { name: "API Docs", exact: true }),
  ).toBeVisible();
});

test("public API docs render on the same origin", async ({ page }) => {
  await page.goto("/api/v1/docs");

  await expect(page).toHaveTitle(/Gatekeeper API/i);
});
