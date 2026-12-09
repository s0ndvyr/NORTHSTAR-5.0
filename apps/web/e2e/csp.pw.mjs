import { test, expect } from "@playwright/test";

// NSX-025: runs only against a build made with NORTHSTAR_CSP=enforce (the policy is opt-in and build-only).
// Any securitypolicyviolation event or CSP console error on any route or action fails the test.
test("enforced Content-Security-Policy causes no violations across every workspace and core action", async ({ page, context }) => {
  const html = await (await page.request.get("/")).text();
  test.skip(!html.includes('http-equiv="Content-Security-Policy"'), "This build has no CSP (build with NORTHSTAR_CSP=enforce).");

  const consoleErrors = [];
  page.on("console", message => { if (message.type() === "error" && /Content.Security.Policy|Refused to/i.test(message.text())) consoleErrors.push(message.text()); });
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", event => window.__cspViolations.push(event.violatedDirective + " " + event.blockedURI));
  });
  const violations = async () => page.evaluate(() => window.__cspViolations);

  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  for (const name of ["Assignments", "Courses", "Calendar", "Study Lab", "Gradebook", "Review Center", "Resources", "AI Workspace"]) {
    await nav.getByRole("link", { name: new RegExp("^" + name) }).click();
    await page.waitForTimeout(150);
    expect(await violations(), "after opening " + name).toEqual([]);
  }

  // Inline style props (progress bars), theme toggle, downloads, attachments and an offline reload.
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Light" }).click();
  await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export backup" }).click()]);
  await page.getByRole("button", { name: "Check attachment files" }).click();
  const assignmentId = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")).assignments[0].id);
  await page.goto("/assignments/" + assignmentId);
  await page.locator('.assignment-artifacts input[type="file"]').setInputFiles({ name: "csp.txt", mimeType: "text/plain", buffer: Buffer.from("csp") });
  await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download csp.txt" }).click()]);
  await page.getByRole("button", { name: "Open command palette" }).click();
  await page.keyboard.press("Escape");
  await page.goto("/courses");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: /Courses/ })).toBeVisible();
  await context.setOffline(false);

  expect(await violations()).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
