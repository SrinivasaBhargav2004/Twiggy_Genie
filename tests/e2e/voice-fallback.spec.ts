import { expect, test } from "@playwright/test";

test("voice input falls back gracefully when SpeechRecognition is unavailable and dark mode toggles", async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  });

  const email = `voice-${Date.now()}@twiggygenie.test`;
  await page.goto("/signup");
  await page.getByPlaceholder("Aarav Sharma").fill("Voice Fallback Tester");
  await page.getByPlaceholder("aarav@example.com").fill(email);
  await page.getByPlaceholder("Minimum 8 characters").fill("StrongPass123!");
  await page.getByRole("button", { name: /Create Account/i }).click();
  await expect(page).toHaveURL(/\/home/);

  await page.getByRole("button", { name: "Toggle theme" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);

  await page.goto("/chat");
  await page.getByRole("button", { name: "Voice input" }).click();
  await expect(page.getByText(/Voice input is not supported/i)).toBeVisible();
  await expect(page.getByPlaceholder(/Ask Genie/i)).toBeEnabled();
});
