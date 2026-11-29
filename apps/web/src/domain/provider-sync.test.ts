import { describe, expect, it } from "vitest";
import { connectedEnvironment } from "../../server/test-support";
import { IDS } from "../../server/fixtures/canvas-fixture-data";
import { runProviderSync, readPageBody, backoffDelay, DEFAULT_RETRY_POLICY } from "./provider-sync";
import { findRecordByExternal, recordsOfType, scopeFreshness } from "./provider-store";

describe("read-only provider synchronization over the real BFF and the simulated upstream (NS-CAI-003, NS-CAN-002)", () => {
  it("initial sync maps every retrieved resource into canonical records and succeeds", async () => {
    const { env, persistence } = await connectedEnvironment();
    const { run, state } = await runProviderSync(env, "initial");
    expect(run.status).toBe("partial"); // HIST 105 files answer 403: isolated, not fatal
    expect(run.scopesFailed).toBe(1);
    expect(state.checkpoints["files/course:" + IDS.hist].status).toBe("permission-denied");
    expect(state.checkpoints["assignments/course:" + IDS.hist].status).toBe("succeeded");
    expect(recordsOfType(state, "course").map(course => course.fields.courseCode).sort()).toEqual(["BIO 220", "CHEM 101", "HIST 105"]);
    expect(recordsOfType(state, "term").length).toBe(2);
    expect(recordsOfType(state, "assignment").length).toBe(12);
    expect(recordsOfType(state, "submission-state").length).toBe(8);
    expect(recordsOfType(state, "module-item").length).toBe(11); // 8 inline + 2 follow-up (BIO week 13) + 1 follow-up (HIST)
    expect(recordsOfType(state, "page").length).toBe(4);
    expect(recordsOfType(state, "file").length).toBe(2);
    expect(recordsOfType(state, "calendar-event").filter(event => event.lifecycle === "active").length).toBe(3);
    expect(run.pagesRead).toBeGreaterThan(run.scopesTotal); // pagination was followed (fixture caps pages at 3 records)
    expect(persistence.snapshot().revision).toBe(state.revision);
  });

  it("preserves 64-bit Canvas IDs as strings and namespaces them by tenant", async () => {
    const { env } = await connectedEnvironment();
    const { state } = await runProviderSync(env, "initial");
    const bio = findRecordByExternal(state, "course", IDS.bio);
    expect(bio?.externalRef.externalId).toBe("1000000000000000101");
    expect(bio?.externalRef.tenantScope).toBe("canvas.simulated.northstar.invalid");
    expect(bio?.id).toMatch(/^ns-crs-/);
  });

  it("keeps the official course name, not the user's Canvas nickname", async () => {
    const { env } = await connectedEnvironment();
    const { state } = await runProviderSync(env, "initial");
    expect(findRecordByExternal(state, "course", IDS.hist)?.fields).toMatchObject({ name: "Modern World History", courseCode: "HIST 105" });
  });

  it("a second identical sync is idempotent: no duplicates, no field changes, revisions stable", async () => {
    const { env } = await connectedEnvironment();
    const first = await runProviderSync(env, "initial");
    const second = await runProviderSync(env, "manual");
    expect(Object.keys(second.state.records).length).toBe(Object.keys(first.state.records).length);
    for (const record of Object.values(second.state.records)) expect(record.localRevision).toBe(first.state.records[record.id].localRevision);
  });

  it("detects provider changes field by field and records schedule history", async () => {
    const { env, harness } = await connectedEnvironment();
    await runProviderSync(env, "initial");
    harness.scenario("due-date-changed");
    const { state } = await runProviderSync(env, "manual");
    const lab = findRecordByExternal(state, "assignment", "1000000000000000201")!;
    expect(lab.localRevision).toBe(2);
    expect(Object.keys(lab.fieldChangedAt)).toContain("dueAt");
    const entry = state.history.filter(item => item.entityId === lab.id && item.kind === "changed").pop()!;
    expect(entry.fields).toContain("dueAt");
    expect(entry.detail.dueAt.from).not.toBe(entry.detail.dueAt.to);
  });

  it("marks a removed record unavailable after one complete read and tombstoned only after repeated evidence", async () => {
    const { env, harness } = await connectedEnvironment();
    await runProviderSync(env, "initial");
    harness.scenario("assignment-removed");
    const once = await runProviderSync(env, "manual");
    const removed = findRecordByExternal(once.state, "assignment", "1000000000000000302")!;
    expect(removed.lifecycle).toBe("unavailable");
    const twice = await runProviderSync(env, "manual");
    expect(findRecordByExternal(twice.state, "assignment", "1000000000000000302")!.lifecycle).toBe("tombstoned");
  });

  it("archives a concluded course and keeps its records as history", async () => {
    const { env, harness } = await connectedEnvironment();
    await runProviderSync(env, "initial");
    harness.scenario("course-concluded");
    const { state } = await runProviderSync(env, "manual");
    const hist = findRecordByExternal(state, "course", IDS.hist)!;
    expect(hist.lifecycle).toBe("archived");
    expect(state.history.some(item => item.entityId === hist.id && item.kind === "archived")).toBe(true);
    expect(recordsOfType(state, "assignment").filter(item => item.fields.courseId === IDS.hist).length).toBe(5);
    harness.scenario("baseline");
    const restored = await runProviderSync(env, "manual");
    expect(findRecordByExternal(restored.state, "course", IDS.hist)!.lifecycle).toBe("active");
  });

  it("honours a 429 Retry-After with a bounded wait and completes", async () => {
    const { env, harness, sleeps } = await connectedEnvironment();
    harness.scenario("rate-limit-once");
    const { state } = await runProviderSync(env, "initial");
    expect(sleeps).toContain(1000);
    expect(state.checkpoints["assignments/course:" + IDS.bio].status).toBe("succeeded");
  });

  it("an outage on page 2 keeps page 1 staged, never commits a truncated list, and resumes from the checkpoint", async () => {
    const { env, harness } = await connectedEnvironment();
    harness.scenario("outage-page-2");
    const first = await runProviderSync(env, "initial");
    const checkpoint = first.state.checkpoints["assignments/course:" + IDS.hist];
    expect(checkpoint.status).toBe("retry-scheduled");
    expect(checkpoint.partial).toBe(true);
    expect(checkpoint.cursor).not.toBeNull();
    expect(checkpoint.staged.length).toBe(3);
    expect(recordsOfType(first.state, "assignment").filter(item => item.fields.courseId === IDS.hist).length).toBe(0);
    expect(first.run.status).toBe("partial");
    harness.scenario("baseline");
    const resumed = await runProviderSync(env, "resume");
    expect(resumed.state.checkpoints["assignments/course:" + IDS.hist].status).toBe("succeeded");
    expect(recordsOfType(resumed.state, "assignment").filter(item => item.fields.courseId === IDS.hist).length).toBe(5);
  });

  it("rejects a malformed page without overwriting the previous complete snapshot", async () => {
    const { env, harness } = await connectedEnvironment();
    await runProviderSync(env, "initial");
    harness.scenario("malformed-pages");
    const { state } = await runProviderSync(env, "manual");
    expect(state.checkpoints["pages/course:" + IDS.bio]).toMatchObject({ status: "failed", errorClass: "schema" });
    expect(recordsOfType(state, "page").filter(page => page.lifecycle === "active").length).toBe(4);
  });

  it("stops on revoked authorization (waiting-for-auth), never loops, and marks the connection for reauthorization", async () => {
    const { env, harness } = await connectedEnvironment();
    await runProviderSync(env, "initial");
    harness.scenario("revoke-token");
    const { run, state } = await runProviderSync(env, "manual");
    expect(run.status).toBe("waiting-for-auth");
    expect(state.connection?.state).toBe("needs-reauthorization");
    expect(recordsOfType(state, "assignment").every(item => item.lifecycle === "active")).toBe(true); // cached data kept
    expect(scopeFreshness(state, "assignments/course:" + IDS.bio, Date.parse("2026-11-29T15:00:00Z"))).toBe("stale");
  });

  it("refreshes an expired access token server-side and continues without user action", async () => {
    const { env, harness } = await connectedEnvironment();
    harness.scenario("expire-token");
    const { run } = await runProviderSync(env, "initial");
    expect(run.status).toBe("partial");
    expect(run.errorClass).toBeNull();
  });

  it("offline: no request is made, the refresh is queued and replayed on reconnect", async () => {
    let online = false;
    const { env, harness } = await connectedEnvironment({ online: () => online });
    const before = harness.config.fixture!.log.length;
    const offline = await runProviderSync(env, "manual");
    expect(offline.run.status).toBe("waiting-for-network");
    expect(offline.state.pendingRefresh).not.toBeNull();
    expect(harness.config.fixture!.log.length).toBe(before);
    online = true;
    const replayed = await runProviderSync(env, "reconnect");
    expect(replayed.state.pendingRefresh).toBeNull();
    expect(recordsOfType(replayed.state, "course").length).toBe(3);
  });

  it("a second tab does not start a concurrent sync while the lease is held", async () => {
    const { env } = await connectedEnvironment();
    await env.update(state => ({ ...state, revision: state.revision + 1, syncLease: { holder: "tab-b", expiresAt: "2026-11-29T15:01:00Z" } }));
    const { run } = await runProviderSync(env, "manual");
    expect(run.status).toBe("queued");
  });

  it("reads a page body on demand and keeps it when the page list is read again", async () => {
    const { env } = await connectedEnvironment();
    await runProviderSync(env, "initial");
    const result = await readPageBody(env, IDS.bio, "enzyme-kinetics-overview");
    expect(result.status).toBe("succeeded");
    const page = recordsOfType(result.state, "page").find(item => item.fields.slug === "enzyme-kinetics-overview")!;
    expect(page.fields.bodyText).toContain("Enzymes lower activation energy.");
    expect(page.fields.bodyText).not.toMatch(/document\.cookie|steal|<script/);
    expect(page.fields.bodyLinks).toEqual([{ label: "Enzyme kinetics", url: "https://en.wikipedia.org/wiki/Enzyme_kinetics" }]);
    const again = await runProviderSync(env, "manual");
    expect(recordsOfType(again.state, "page").find(item => item.fields.slug === "enzyme-kinetics-overview")!.fields.bodyText).toContain("activation energy");
  });

  it("backoff is exponential, jittered and bounded", () => {
    expect(backoffDelay(DEFAULT_RETRY_POLICY, 0, 0, null)).toBe(500);
    expect(backoffDelay(DEFAULT_RETRY_POLICY, 2, 1, null)).toBe(4000);
    expect(backoffDelay(DEFAULT_RETRY_POLICY, 10, 1, null)).toBe(30000);
    expect(backoffDelay(DEFAULT_RETRY_POLICY, 1, 0.5, 2500)).toBe(2500);
  });
});
