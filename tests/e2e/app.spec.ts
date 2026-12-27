import { expect, test } from "@playwright/test";

test("landing page renders and navigates cleanly", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Order exactly what you crave/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Start Ordering/i }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Try Genie AI/i })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: "test-results/landing-desktop.png", fullPage: true });
  expect(consoleErrors.filter((e) => !e.includes("401"))).toHaveLength(0);
});

test("signup, browse restaurants, add to cart, checkout, track, chat, and MCP settings", async ({ page }) => {
  const email = `e2e-${Date.now()}@twiggygenie.test`;
  await page.goto("/signup");
  await page.getByPlaceholder("Aarav Sharma").fill("Playwright Tester");
  await page.getByPlaceholder("aarav@example.com").fill(email);
  await page.getByPlaceholder("Minimum 8 characters").fill("StrongPass123!");
  await page.getByRole("button", { name: /Create Account/i }).click();

  await expect(page).toHaveURL(/\/home/);
  await expect(page.getByText(/Recommended for you/i)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: "test-results/home-dashboard.png" });

  await page.getByRole("link", { name: "Restaurants" }).first().click();
  await expect(page).toHaveURL(/\/restaurants/);
  await expect(page.getByRole("link", { name: /Chaat Hub 1/i }).first()).toBeVisible();

  await page.getByRole("link", { name: /Chaat Hub 1/i }).first().click();
  await expect(page).toHaveURL(/\/restaurants\/R001/);

  await page.getByRole("button", { name: "Add" }).first().click();
  await expect(page.getByText(/Added to cart/i)).toBeVisible();
  await page.getByRole("link", { name: "1" }).first().click();
  await expect(page).toHaveURL(/\/cart/);

  await page.getByRole("button", { name: "Preview Order" }).click();
  await expect(page).toHaveURL(/\/checkout/);
  await page.getByRole("button", { name: "Generate Preview" }).click();
  await expect(page.getByText(/Verified Preview/i)).toBeVisible();
  await page.getByRole("button", { name: /Confirm & Place Order/i }).click();

  await expect(page).toHaveURL(/\/orders\/.*\/track/);
  await expect(page.getByText(/Live Order Tracking/i)).toBeVisible();
  await page.screenshot({ path: "test-results/order-tracking.png" });

  await page.goto("/chat");
  await expect(page.getByText(/What are you craving/i)).toBeVisible();
  await page.screenshot({ path: "test-results/genie-chat.png" });

  await page.goto("/settings/mcp");
  await expect(page.getByText(/Streamable HTTP Endpoint/i)).toBeVisible();
  await page.getByRole("button", { name: /Create Token/i }).click();
  await expect(page.getByText(/Save this token now/i)).toBeVisible();
  await page.screenshot({ path: "test-results/mcp-settings.png" });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/chat");
  await expect(page.getByRole("button", { name: /Cart/i })).toBeVisible();
  await page.screenshot({ path: "test-results/genie-chat-mobile.png" });
});
