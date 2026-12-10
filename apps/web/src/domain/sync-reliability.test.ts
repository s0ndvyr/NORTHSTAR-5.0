import { describe, expect, it } from "vitest";
import { connectedEnvironment } from "../../server/test-support";
import { IDS } from "../../server/fixtures/canvas-fixture-data";
import { RESTRICTED_RECHECK_MS, isRestrictedCheckpoint, runProviderSync, type ProviderTransport } from "./provider-sync";
import { latestSuccessfulSync, recordsOfType, type ProviderState } from "./provider-store";
import type { ProviderReadRequest } from "./canvas-resources";

/**
 * NORTHSTAR 5.0.5.7 final stabilization: synchronization reliability (owner report NSR-20261210-hxh224).
 * All against NORTHSTAR's real BFF handler and the simulated Canvas; no real token anywhere.
 */

type Read = ProviderReadRequest & { cursor: string | null };

/** Wraps the real transport: records every request and lets a test make chosen requests fail to connect. */
function instrument(transport: ProviderTransport, failWhen: (read: Read, index: number) => boolean = () => false) {
  const reads: Read[] = [];
  const wrapped: ProviderTransport = {
    async read(request, cursor, signal) {
      const read = { ...request, cursor };
      reads.push(read);
      if (failWhen(read, reads.length - 1)) throw new TypeError("Load failed"); // what Safari's fetch throws
      return transport.read(request, cursor, signal);
    },
  };
  return { reads, wrapped };
}

const records = (state: ProviderState) => Object.values(state.records).filter(record => record.lifecycle !== "tombstoned").length;
const ids = (state: ProviderState) => Object.values(state.records).map(record => record.entityType + ":" + record.externalRef.externalId).sort();

describe("5.0.5.7 synchronization reliability", () => {
  it("(4) a request that cannot connect while the device is online is retried with backoff, and the run completes", async () => {
    const { env, harness, sleeps } = await connectedEnvironment();
    // The first profile request fails like an iPad waking from the background (fetch TypeError after ~900 ms).
    const { reads, wrapped } = instrument(harness.client.transport, (read, index) => read.resource === "profile" && index === 0);
    const { run, state } = await runProviderSync({ ...env, transport: wrapped }, "automatic");
    expect(run.status).toBe("succeeded");
    expect(reads.filter(read => read.resource === "profile").length).toBe(2);
    expect(sleeps.length).toBeGreaterThan(0); // backoff, not an immediate loop
    expect(sleeps[0]).toBeGreaterThanOrEqual(500);
    expect(recordsOfType(state, "course").length).toBe(3);
  });

  it("(4) negative control: offline, nothing is retried and the refresh is queued for reconnect", async () => {
    const { env, harness, sleeps } = await connectedEnvironment({ online: () => false });
    const { reads, wrapped } = instrument(harness.client.transport);
    const { run, state } = await runProviderSync({ ...env, transport: wrapped }, "automatic");
    expect(run.status).toBe("waiting-for-network");
    expect(reads.length).toBe(0);
    expect(sleeps.length).toBe(0);
    expect(state.pendingRefresh).not.toBeNull();
  });

  it("(5)(6) a run that loses the network keeps the previous complete copy, is not a success, and the retry adds no duplicates", async () => {
    let clock = new Date("2026-11-29T15:00:00Z");
    const { env, harness } = await connectedEnvironment({ now: () => clock });
    const first = await runProviderSync(env, "initial");
    expect(first.run.status).toBe("succeeded");
    const before = ids(first.state);
    const lastGood = latestSuccessfulSync(first.state);

    clock = new Date(clock.getTime() + 31 * 60_000);
    // Every request after the courses list fails to connect, on every retry: a real outage during the run.
    const outage = instrument(harness.client.transport, read => read.resource !== "profile" && read.resource !== "courses");
    const failed = await runProviderSync({ ...env, transport: outage.wrapped }, "automatic");
    expect(failed.run.status).toBe("waiting-for-network");
    expect(latestSuccessfulSync(failed.state)).toBe(lastGood); // the failed attempt is not recorded as a success
    expect(ids(failed.state)).toEqual(before); // nothing removed, nothing marked missing
    expect(records(failed.state)).toBe(records(first.state));
    expect(failed.state.pendingRefresh?.trigger).toBe("reconnect");

    clock = new Date(clock.getTime() + 60_000);
    const recovered = await runProviderSync(env, "reconnect");
    expect(recovered.run.status).toBe("succeeded");
    expect(ids(recovered.state)).toEqual(before); // deduplicated by external identity
    expect(latestSuccessfulSync(recovered.state)).toBe(clock.toISOString());
  });

  it("(1)(2)(7) Files 403 and Pages 404 are restricted areas: the run succeeds, every other resource of the course arrives", async () => {
    const { env, harness } = await connectedEnvironment();
    harness.scenario("pages-disabled");
    const { run, state } = await runProviderSync(env, "initial");
    expect(run).toMatchObject({ status: "succeeded", scopesFailed: 0, scopesRestricted: 2 });
    const files = state.checkpoints["files/course:" + IDS.hist];
    const pages = state.checkpoints["pages/course:" + IDS.bio];
    expect(files).toMatchObject({ status: "permission-denied", errorClass: "forbidden", retryAt: null });
    expect(pages).toMatchObject({ errorClass: "not-found", retryAt: null });
    expect(isRestrictedCheckpoint(files)).toBe(true);
    expect(isRestrictedCheckpoint(pages)).toBe(true);
    for (const course of [IDS.hist, IDS.bio]) {
      for (const resource of ["assignment-groups", "assignments", "submissions", "modules"]) expect(state.checkpoints[resource + "/course:" + course].status).toBe("succeeded");
    }
    expect(recordsOfType(state, "assignment").filter(item => item.fields.courseId === IDS.hist).length).toBeGreaterThan(0);
  });

  it("(1)(2) a restricted area is not asked again by automatic runs for a day; a manual refresh, or a day later, asks again", async () => {
    let clock = new Date("2026-11-29T15:00:00Z");
    const { env, harness } = await connectedEnvironment({ now: () => clock });
    harness.scenario("pages-disabled");
    await runProviderSync(env, "initial");
    const asked = (reads: Read[]) => reads.filter(read => (read.resource === "files" && read.params.course === IDS.hist) || (read.resource === "pages" && read.params.course === IDS.bio)).length;

    clock = new Date(clock.getTime() + 31 * 60_000);
    const automatic = instrument(harness.client.transport);
    const auto = await runProviderSync({ ...env, transport: automatic.wrapped }, "automatic");
    expect(asked(automatic.reads)).toBe(0);
    expect(auto.run).toMatchObject({ status: "succeeded", scopesRestricted: 2, scopesFailed: 0 });
    expect(automatic.reads.some(read => read.resource === "assignments" && read.params.course === IDS.hist)).toBe(true);

    const manual = instrument(harness.client.transport);
    await runProviderSync({ ...env, transport: manual.wrapped }, "manual");
    expect(asked(manual.reads)).toBe(2);

    clock = new Date(clock.getTime() + RESTRICTED_RECHECK_MS);
    const later = instrument(harness.client.transport);
    await runProviderSync({ ...env, transport: later.wrapped }, "automatic");
    expect(asked(later.reads)).toBe(2);

    // When the school turns the area on again, the next check reads it.
    harness.scenario("baseline");
    clock = new Date(clock.getTime() + RESTRICTED_RECHECK_MS);
    const reopened = await runProviderSync(env, "automatic");
    expect(reopened.state.checkpoints["pages/course:" + IDS.bio].status).toBe("succeeded");
  });

  it("(3) an invalid or revoked token stops the run for reauthorization; a permission refusal does not", async () => {
    const { env, harness } = await connectedEnvironment();
    const permission = await runProviderSync(env, "initial"); // baseline: HIST files 403
    expect(permission.run.status).toBe("succeeded");
    expect(permission.state.connection?.state).toBe("connected");
    harness.scenario("revoke-token");
    const revoked = await runProviderSync(env, "manual");
    expect(revoked.run.status).toBe("waiting-for-auth");
    expect(revoked.state.connection?.state).toBe("needs-reauthorization");
    expect(records(revoked.state)).toBe(records(permission.state)); // cached Canvas data kept
  });

  it("(10) two runs started together: one reads, the other is queued and sends nothing", async () => {
    const { env, harness } = await connectedEnvironment();
    const second = instrument(harness.client.transport);
    const [a, b] = await Promise.all([runProviderSync(env, "automatic"), runProviderSync({ ...env, holder: "tab-b", transport: second.wrapped }, "automatic")]);
    expect([a.run.status, b.run.status].sort()).toEqual(["queued", "succeeded"]);
    expect(second.reads.length).toBe(0);
  });
});
