import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { DataSource } from "../domain/data-source";
import { createBffClient, type BridgeProbe, type ServerDiagnosticsResult, type ServerOwner, type TokenConnectResult } from "../domain/provider-transport";
import { createDefaultProviderPersistence, deleteProviderDatabase, estimateProviderStorage, readRawProviderData, requestPersistentProviderStorage, ProviderStorageError, isStorageException, type ProviderPersistence } from "../domain/provider-persistence";
import {
  AUTO_REFRESH_CHECK_MS, applyOverlayOperation, autoRefreshDue, emptyProviderState, forgetProviderRecords, markConnection, newLocalId, recordFreshness, removePersonalOverlays, removeProviderSourcedData, resolveConflict, validateOverlayPatch,
  type ConflictChoice, type OverlayEntityType, type ProviderConnection, type ProviderSettings, type ProviderState, type SyncRun, type SyncTrigger,
} from "../domain/provider-store";
import { readPageBody, releaseSyncLease, runProviderSync, type SyncEnvironment } from "../domain/provider-sync";
import { recordDiagnosticEvent } from "../domain/diagnostic-hub";
import { createAcademicEventConsumer } from "../domain/academic-events";
import { PROVIDER_EVENT_CHANNEL, createProviderEvent, parseProviderEvent, type ProviderChangeEvent, type ProviderEventType } from "../domain/provider-events";
import type { BffConnectionStatus, DisconnectResult } from "../domain/bff-contract";
import { applyProviderPersonalRestore, createProviderPersonalExport, inspectRawProviderData, previewProviderPersonalRestore, verifyProviderIntegrity, type IntegrityReport, type RawProviderInspection, type RestorePreview } from "../domain/provider-lifecycle";
import { projectWorkspace, type ProviderViewIndex } from "../domain/academic-projection";
import { initialSnapshot } from "../domain/academic-repository";

/**
 * React binding of the provider domain (CAI-DEC-02 event-driven updates, CAI-DEC-05 offline behaviour). Owns no
 * academic data itself: it loads the provider store from IndexedDB, runs read-only syncs through the BFF, applies
 * NORTHSTAR-owned overlay edits, and re-reads the store when another tab announces a committed revision.
 */
export interface ProviderController {
  ready: boolean;
  state: ProviderState;
  bridge: BridgeProbe | null;
  /** Owner sign-in on the NORTHSTAR server; null where the host has none (development and preview). */
  serverOwner: ServerOwner | null;
  ownerLogin(passphrase: string): Promise<{ ok: boolean; message: string }>;
  /** Signs the owner out; a reason (for example an expired sign-in for a sensitive action) is shown at the next sign-in. */
  ownerLogout(reason?: string): Promise<void>;
  /** Why the owner was signed out, until the next successful sign-in (5.0.5.4 Stage D). */
  signInNotice: string | null;
  online: boolean;
  syncing: SyncRun | null;
  storageMessage: string;
  durable: boolean;
  connect(): void;
  /**
   * 5.0.5.4 personal-token mode: hands the token to the server once and starts the first sync on success. The caller
   * must clear its input field afterwards; the controller keeps nothing.
   */
  connectToken(institution: string, token: string): Promise<TokenConnectResult>;
  /** Reports what Canvas confirmed about the revocation (5.0.5.3 G-4). */
  disconnect(removeCachedData: boolean): Promise<DisconnectResult>;
  refresh(trigger?: SyncTrigger): Promise<void>;
  readPage(courseExternalId: string, slug: string): Promise<string>;
  saveOverlay(entityType: OverlayEntityType, entityId: string, patch: Record<string, unknown>, description: string): Promise<{ ok: boolean; message: string }>;
  resolve(conflictId: string, choice: ConflictChoice): Promise<{ ok: boolean; message: string }>;
  setSettings(settings: Partial<ProviderSettings>): Promise<void>;
  /** Removes all provider-sourced data and the connection; personal plans and notes for Canvas items are kept. */
  removeAllProviderData(): Promise<boolean>;
  /** Separately confirmed: deletes the personal plans and notes kept for Canvas items. */
  removePersonalCanvasData(): Promise<boolean>;
  /** The stored provider data cannot be read (unknown format or corruption): nothing is written until the user decides. */
  storageProblem: "unreadable" | null;
  inspectRaw(raw: string): RawProviderInspection;
  /** Only for an unreadable store, after its raw download: replaces it with an empty store. */
  startNewProviderStore(): Promise<boolean>;
  storage: { usage: number; quota: number; persisted: boolean } | null;
  exportPersonal(): string;
  previewRestore(raw: string): RestorePreview;
  applyRestore(preview: Extract<RestorePreview, { ok: true }>): Promise<boolean>;
  verifyIntegrity(): IntegrityReport;
  readUnreadableData(): Promise<string | null>;
  /** 5.0.5.7 Developer Console: the owner-only server snapshot (reads only). */
  serverDiagnostics(): Promise<ServerDiagnosticsResult>;
  /** 5.0.5.7 Developer Console: asks the server for its Canvas status again (no Canvas request). */
  recheck(): Promise<void>;
}

const holder = newLocalId("tab");

/**
 * Lease liveness over BroadcastChannel (D2, 2026-11-30): a tab that reloaded or closed mid-sync cannot release its
 * lease reliably (IndexedDB writes during pagehide may not complete), so before waiting for an unexpired lease the
 * engine asks its holder. Live tabs answer within milliseconds; no answer in 400 ms means the holder is gone.
 */
export const LEASE_CHANNEL = "northstar-provider-lease-v1";
function isHolderAlive(other: string): Promise<boolean> {
  if (typeof BroadcastChannel === "undefined") return Promise.resolve(true);
  return new Promise(resolve => {
    const channel = new BroadcastChannel(LEASE_CHANNEL);
    const nonce = newLocalId("probe");
    const done = (alive: boolean) => { clearTimeout(timer); channel.close(); resolve(alive); };
    const timer = setTimeout(() => done(false), 400);
    channel.onmessage = message => { const data = message.data as { type?: string; holder?: string; nonce?: string }; if (data?.type === "lease-alive" && data.holder === other && data.nonce === nonce) done(true); };
    channel.postMessage({ type: "lease-probe", holder: other, nonce });
  });
}

function connectionFrom(status: BffConnectionStatus, previous: ProviderConnection | null, now: string): ProviderConnection | null {
  if (!status.tenantScope || !status.tenantOrigin) return previous;
  const state = status.state === "connected" ? "connected" : status.state === "needs-reauthorization" ? "needs-reauthorization" : "disconnected";
  if (state === "disconnected" && !previous) return null;
  return {
    provider: "canvas", mode: status.mode, tenantScope: status.tenantScope, tenantOrigin: status.tenantOrigin, state,
    userExternalId: status.user?.externalId ?? previous?.userExternalId ?? null, userName: status.user?.name ?? previous?.userName ?? null,
    connectedAt: status.connectedAt ?? previous?.connectedAt ?? null, disconnectedAt: state === "connected" ? null : previous?.disconnectedAt ?? now,
    grantedResources: state === "connected" ? status.grantedResources : [],
  };
}

function sameConnection(a: ProviderConnection | null, b: ProviderConnection | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function useProviderStore(): ProviderController {
  const persistence = useMemo<ProviderPersistence>(() => createDefaultProviderPersistence(), []);
  const client = useMemo(() => createBffClient(), []);
  const [state, setState] = useState<ProviderState>(() => emptyProviderState());
  const [ready, setReady] = useState(false);
  const [bridge, setBridge] = useState<BridgeProbe | null>(null);
  const [serverOwner, setServerOwner] = useState<ServerOwner | null>(null);
  const [signInNotice, setSignInNotice] = useState<string | null>(null);
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [syncing, setSyncing] = useState<SyncRun | null>(null);
  const lastProbeSignature = useRef<string | null>(null);
  const [storageMessage, setStorageMessage] = useState("");
  const [storage, setStorage] = useState<ProviderController["storage"]>(null);
  const [storageProblem, setStorageProblemState] = useState<"unreadable" | null>(null);
  const unreadableRef = useRef(false);
  const setStorageProblem = useCallback((problem: "unreadable" | null) => { unreadableRef.current = problem === "unreadable"; setStorageProblemState(problem); }, []);
  const channel = useRef<BroadcastChannel | null>(null);
  const consumer = useRef(createAcademicEventConsumer<ProviderChangeEvent>(0));
  const running = useRef(false);

  const announce = useCallback((type: ProviderEventType, next: ProviderState, changes: ProviderChangeEvent["payload"]["changes"] = [], source: ProviderChangeEvent["source"] = "user-action") => {
    consumer.current.observe(next.revision);
    try { channel.current?.postMessage(createProviderEvent(type, next.revision, source, changes)); } catch { /* channel closed */ }
  }, []);

  const update = useCallback(async (updater: (current: ProviderState) => ProviderState): Promise<ProviderState> => {
    try {
      const next = await persistence.update(updater);
      setState(previous => (previous.revision === next.revision ? previous : next));
      setStorageMessage("");
      return next;
    } catch (error) {
      // An unreadable store keeps its specific recovery message; a failed write there is expected and harmless.
      if (unreadableRef.current) throw error;
      setStorageMessage(error instanceof ProviderStorageError && error.reason === "quota"
        ? "This device is out of storage. Canvas data could not be saved; your personal NORTHSTAR data was not removed."
        : "Canvas data could not be saved on this device. Nothing was deleted; try again.");
      throw error;
    }
  }, [persistence]);

  const reload = useCallback(async () => {
    try {
      const next = await persistence.load();
      setState(previous => (previous.revision === next.revision ? previous : next));
      consumer.current.observe(next.revision);
      setStorageProblem(null);
    } catch {
      // Never replace what cannot be read (acceptance test A): every update fails on this store until the user downloads
      // it and explicitly starts a new store.
      setStorageProblem("unreadable");
      setStorageMessage("Saved Canvas data on this device could not be read. Nothing has been changed or deleted. Download it before starting a new Canvas store.");
    }
  }, [persistence, setStorageProblem]);

  const environment = useCallback((): SyncEnvironment => ({
    transport: client.transport,
    update,
    now: () => new Date(),
    sleep: (ms, signal) => new Promise(resolve => { const timer = setTimeout(resolve, ms); signal?.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true }); }),
    random: Math.random,
    isOnline: () => navigator.onLine,
    holder,
    isHolderAlive,
    onProgress: run => setSyncing(previous => (run.finishedAt ? null : previous && previous.pagesRead === run.pagesRead && previous.status === run.status ? previous : run)),
    onChanges: (changes, conflicts, current) => {
      announce("provider.records.changed.v1", current, [...changes.map(change => ({ entityType: change.entityType, entityId: change.entityId, kind: change.kind })), ...conflicts.map(conflict => ({ entityType: conflict.entityType, entityId: conflict.entityId, kind: "conflict" as const }))], "provider-sync");
    },
  }), [client, update, announce]);

  const retryTimer = useRef<number | null>(null);
  const refresh = useCallback(async (trigger: SyncTrigger = "manual"): Promise<void> => {
    if (running.current || unreadableRef.current) return;
    running.current = true;
    // Shown as in progress immediately, before the lease and the first request (NS-CAI-008).
    setSyncing({ id: "starting", trigger, startedAt: new Date().toISOString(), finishedAt: null, status: "queued", scopesTotal: 0, scopesSucceeded: 0, scopesFailed: 0, pagesRead: 0, recordsAccepted: 0, recordsRejected: 0, requestCost: 0, rateLimitRemaining: null, correlationId: "", errorClass: null });
    let retryAt: number | null = null;
    try {
      // Ask the browser to protect this data under storage pressure once a connection is in use (best effort).
      if (trigger === "initial") void requestPersistentProviderStorage();
      recordDiagnosticEvent({ severity: "info", subsystem: "canvas-sync", code: "sync.start", outcome: "unknown", message: "Canvas synchronization started (" + trigger + ")", context: { trigger } });
      const started = Date.now();
      const outcome = await runProviderSync(environment(), trigger);
      const run = outcome.run;
      recordDiagnosticEvent({
        severity: run.status === "failed" ? "error" : run.status === "partial" ? "warning" : "info", subsystem: "canvas-sync", code: "sync.finish",
        outcome: run.status === "succeeded" ? "success" : run.status === "partial" ? "partial" : run.status === "queued" ? "skipped" : "failure",
        durationMs: Date.now() - started, recoveryKey: "sync",
        message: run.status === "queued" ? "Synchronization waited: another NORTHSTAR tab is synchronizing" : "Canvas synchronization " + run.status + ": " + run.scopesSucceeded + "/" + run.scopesTotal + " resources" + (run.scopesRestricted ? " (" + run.scopesRestricted + " not shared by Canvas)" : "") + ", " + run.pagesRead + " pages, " + run.recordsAccepted + " records",
        context: { trigger, status: run.status, scopesTotal: run.scopesTotal, scopesSucceeded: run.scopesSucceeded, scopesFailed: run.scopesFailed, scopesRestricted: run.scopesRestricted ?? 0, pagesRead: run.pagesRead, recordsAccepted: run.recordsAccepted, recordsRejected: run.recordsRejected, rateLimitRemaining: run.rateLimitRemaining, errorClass: run.errorClass, runCorrelation: run.correlationId || null },
      });
      void estimateProviderStorage().then(setStorage);
      // Another tab holds the lease: try once more when it expires instead of silently doing nothing.
      if (outcome.run.status === "queued" && outcome.state.syncLease) retryAt = Date.parse(outcome.state.syncLease.expiresAt) + 1000;
      announce(outcome.run.status === "failed" ? "provider.sync.failed.v1" : "provider.sync.progressed.v1", outcome.state, [], "provider-sync");
      // A run that did not fully succeed may mean the server changed the connection (5.0.5.4: Canvas refused the personal
      // token and the server erased it): read the server's status again so the Canvas page explains it.
      if (outcome.run.status !== "succeeded" && outcome.run.status !== "queued") void probeRef.current?.();
    } catch (error) {
      /* storage errors are surfaced through storageMessage */
      // 5.0.5.7: only a storage failure is called one; an application exception is reported as such (never its message).
      const name = error instanceof Error ? error.name : "unknown";
      if (isStorageException(error)) {
        const reason = error instanceof ProviderStorageError ? error.reason : "browser";
        recordDiagnosticEvent({ severity: "error", subsystem: "storage", code: "sync.storage", outcome: "failure", recoveryKey: "sync", message: "Synchronization stopped: the provider store could not be read or written (" + reason + ")", context: { errorName: name, reason } });
      } else {
        recordDiagnosticEvent({ severity: "error", subsystem: "canvas-sync", code: "sync.exception", outcome: "failure", recoveryKey: "sync", message: "Synchronization stopped by an unexpected application error (" + name + ")", context: { errorName: name } });
      }
    } finally {
      running.current = false;
      setSyncing(null);
    }
    if (retryAt !== null && retryTimer.current === null) {
      retryTimer.current = window.setTimeout(() => { retryTimer.current = null; void refreshRef.current?.(trigger); }, Math.max(1000, retryAt - Date.now()));
    }
  }, [environment, announce]);
  const refreshRef = useRef<((trigger: SyncTrigger) => Promise<void>) | null>(null);
  const probeRef = useRef<(() => Promise<BridgeProbe>) | null>(null);
  refreshRef.current = refresh;
  /** Scheduled sync check (5.0.5.3 G-6): the rule is autoRefreshDue (domain/provider-store.ts). */
  const autoRefreshCheck = useRef<(() => Promise<void>) | null>(null);
  autoRefreshCheck.current = async () => {
    if (running.current) return;
    const current = await persistence.load().catch(() => null);
    if (current && autoRefreshDue(current, Date.now(), { online: navigator.onLine, visible: document.visibilityState === "visible" })) void refresh("automatic");
  };

  // Answer liveness probes for this tab's lease.
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(LEASE_CHANNEL);
    channel.onmessage = message => { const data = message.data as { type?: string; holder?: string; nonce?: string }; if (data?.type === "lease-probe" && data.holder === holder && typeof data.nonce === "string") channel.postMessage({ type: "lease-alive", holder, nonce: data.nonce }); };
    return () => channel.close();
  }, []);

  // A run cut off by reload, navigation or closing must not hold the lease or stay "running" (D2, 2026-11-30).
  useEffect(() => {
    const release = () => { void persistence.update(current => releaseSyncLease(current, holder, new Date().toISOString())).catch(() => undefined); };
    window.addEventListener("pagehide", release);
    return () => { window.removeEventListener("pagehide", release); if (retryTimer.current !== null) window.clearTimeout(retryTimer.current); };
  }, [persistence]);

  const probe = useCallback(async (): Promise<BridgeProbe> => {
    const [result, owner] = await Promise.all([client.probe(), client.serverOwner()]);
    setServerOwner(previous => (JSON.stringify(previous) === JSON.stringify(owner) ? previous : owner));
    // Re-render only when the bridge answer changed (route transitions should not be disturbed by an unchanged probe).
    setBridge(previous => (JSON.stringify(previous) === JSON.stringify(result) ? previous : result));
    // 5.0.5.7: a change in what the server reports is a diagnostic event (state and flags only).
    const signature = JSON.stringify(result.available ? [result.status.mode, result.status.state, result.status.authMode ?? null, result.status.credential?.state ?? null, result.status.encryption?.ready ?? null, result.status.gate.open] : [result.reason]);
    if (signature !== lastProbeSignature.current) {
      lastProbeSignature.current = signature;
      const encryption = result.available ? result.status.encryption : undefined;
      recordDiagnosticEvent(result.available
        ? { severity: "info", subsystem: "worker", code: "bridge.status", outcome: "success", recoveryKey: "bridge", message: "Server reports Canvas " + result.status.mode + " · " + result.status.state + (result.status.authMode === "personal-token" ? " · personal token " + (result.status.credential?.state ?? "not saved") : ""),
            context: { mode: result.status.mode, state: result.status.state, authMode: result.status.authMode ?? "oauth", credentialState: result.status.credential?.state ?? null, credentialProfile: result.status.credential?.profile ?? null, gateOpen: result.status.gate.open, tenantHost: result.status.tenantScope, grantedResources: result.status.grantedResources.length } }
        : { severity: result.reason === "offline" ? "warning" : "info", subsystem: "worker", code: "bridge.status", outcome: result.reason === "offline" ? "failure" : "unknown", recoveryKey: "bridge", message: "Canvas status unavailable: " + result.reason, context: { reason: result.reason } });
      if (encryption) recordDiagnosticEvent({ severity: encryption.ready ? "info" : "error", subsystem: "encryption", code: "encryption.status", outcome: encryption.ready ? "success" : "failure", recoveryKey: "encryption",
        message: encryption.ready ? "Server encryption self-test passed (key generation " + (encryption.keyGeneration ?? "?") + ")" : "Server encryption is not ready: a token cannot be saved", context: { ready: encryption.ready, keyGeneration: encryption.keyGeneration, previousKey: encryption.previousKey } });
    }
    if (result.available) {
      const now = new Date().toISOString();
      const current = await persistence.load().catch(() => null);
      const next = connectionFrom(result.status, current?.connection ?? null, now);
      if (current && !sameConnection(current.connection, next)) {
        const committed = await update(previous => markConnection(previous, next, now)).catch(() => null);
        if (committed) announce("provider.connection.changed.v1", committed);
      }
    }
    return result;
  }, [client, persistence, update, announce]);
  probeRef.current = probe;

  // Load, probe, and finish an OAuth return (?canvas=connected) with the initial read.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await reload();
      if (cancelled) return;
      setReady(true);
      void estimateProviderStorage().then(setStorage);
      const result = await probe();
      const params = new URLSearchParams(window.location.search);
      if (result.available && result.status.state === "connected" && params.get("canvas") === "connected") void refresh("initial");
      // Opening the app counts as a scheduled check (5.0.5.3 G-6): stale data is refreshed without waiting for a tab switch.
      else if (result.available && result.status.state === "connected") void autoRefreshCheck.current?.();
    })();
    return () => { cancelled = true; };
  }, [reload, probe, refresh]);

  // Cross-tab propagation: re-read the store when another tab commits a newer revision.
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const bc = new BroadcastChannel(PROVIDER_EVENT_CHANNEL);
    channel.current = bc;
    bc.onmessage = message => {
      const event = parseProviderEvent(message.data);
      if (event && consumer.current.accept(event) === "apply") void reload();
    };
    return () => { bc.close(); channel.current = null; };
  }, [reload]);

  // Reconnect: replay a queued refresh; visible-status refresh when data is older than the configured interval.
  useEffect(() => {
    const onOnline = () => { setOnline(true); void (async () => { const result = await probe(); if (result.available && result.status.state === "connected") { const current = await persistence.load(); if (current.pendingRefresh || Object.values(current.overlays).some(item => item.reconciliation === "pending-reconciliation")) void refresh("reconnect"); } })(); };
    const onOffline = () => setOnline(false);
    const onVisible = () => { void autoRefreshCheck.current?.(); };
    // While the page stays visible, the schedule is checked once a minute (5.0.5.3 G-6).
    const interval = window.setInterval(() => { void autoRefreshCheck.current?.(); }, AUTO_REFRESH_CHECK_MS);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(interval); window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); document.removeEventListener("visibilitychange", onVisible); };
  }, [probe, persistence, refresh]);

  const saveOverlay = useCallback<ProviderController["saveOverlay"]>(async (entityType, entityId, patch, description) => {
    const valid = validateOverlayPatch(entityType, patch);
    if (!valid.ok) return { ok: false, message: "Not saved: " + valid.reason + "." };
    const base = await persistence.load();
    const record = base.records[entityId];
    if (!record) return { ok: false, message: "Not saved: the Canvas record is no longer available on this device." };
    const unverified = !navigator.onLine || base.connection?.state !== "connected" || recordFreshness(base, record, Date.now()) !== "current";
    const operationId = newLocalId("op");
    const now = new Date().toISOString();
    try {
      const next = await update(current => applyOverlayOperation(current, { operationId, entityId, patch: valid.value, baseOverlayRevision: base.overlays[entityId]?.revision ?? 0, baseRecordRevision: record.localRevision, createdAt: now, unverified, description }, now).state);
      announce("provider.overlay.saved.v1", next, [{ entityType: record.entityType, entityId, kind: "overlay" }]);
      const conflicted = next.operations.find(item => item.operationId === operationId)?.state === "conflict";
      return { ok: true, message: conflicted ? "Saved on this device, but another tab changed the same field first. Review it in Canvas › Conflicts." : unverified ? "Saved on this device. It will be checked against Canvas when data is current." : "Saved on this device." };
    } catch {
      return { ok: false, message: "Not saved: this device could not store the change." };
    }
  }, [persistence, update, announce]);

  const resolve = useCallback<ProviderController["resolve"]>(async (conflictId, choice) => {
    let error = "";
    try {
      const next = await update(current => { const result = resolveConflict(current, conflictId, choice, new Date().toISOString()); if ("error" in result) { error = result.error; return current; } return result.state; });
      if (error) return { ok: false, message: error };
      announce("provider.conflict.resolved.v1", next);
      return { ok: true, message: "Resolution saved." };
    } catch { return { ok: false, message: "The resolution could not be saved." }; }
  }, [update, announce]);

  const disconnect = useCallback(async (removeCachedData: boolean) => {
    const result = await client.disconnect();
    const now = new Date().toISOString();
    const next = await update(current => {
      const disconnected = markConnection(current, current.connection ? { ...current.connection, state: "disconnected", disconnectedAt: now, grantedResources: [] } : null, now);
      return removeCachedData ? forgetProviderRecords(disconnected, false) : disconnected;
    }).catch(() => null);
    if (next) announce("provider.connection.changed.v1", next);
    await probe();
    return result;
  }, [client, update, announce, probe]);

  const connectToken = useCallback(async (institution: string, token: string): Promise<TokenConnectResult> => {
    const host = bridge?.available ? bridge.status.tenantScope : null;
    const result = await client.connectWithToken(institution, token, host);
    const probed = await probe();
    if (result.ok && probed.available && probed.status.state === "connected") void refresh("initial");
    return result;
  }, [client, bridge, probe, refresh]);

  const ownerLogin = useCallback(async (passphrase: string) => {
    const result = await client.ownerLogin(passphrase);
    if (result.ok) setSignInNotice(null);
    await probe();
    return result;
  }, [client, probe]);

  const ownerLogout = useCallback(async (reason?: string) => {
    await client.ownerLogout();
    setSignInNotice(reason ?? null);
    await probe();
  }, [client, probe]);

  const readPage = useCallback(async (courseExternalId: string, slug: string) => {
    const result = await readPageBody(environment(), courseExternalId, slug).catch(() => null);
    return result?.status ?? "failed";
  }, [environment]);

  const setSettings = useCallback(async (settings: Partial<ProviderSettings>) => {
    await update(current => ({ ...current, revision: current.revision + 1, settings: { ...current.settings, ...settings } })).catch(() => undefined);
  }, [update]);

  const removeAllProviderData = useCallback(async () => {
    if (state.connection?.state === "connected") await client.disconnect();
    const next = await update(current => removeProviderSourcedData(current)).catch(() => null);
    if (next) announce("provider.connection.changed.v1", next);
    await probe();
    return next !== null;
  }, [state.connection, client, update, announce, probe]);

  const removePersonalCanvasData = useCallback(async () => {
    const next = await update(current => removePersonalOverlays(current)).catch(() => null);
    if (next) announce("provider.overlay.saved.v1", next);
    return next !== null;
  }, [update, announce]);

  const startNewProviderStore = useCallback(async () => {
    if (storageProblem !== "unreadable") return false;
    persistence.close();
    const ok = await deleteProviderDatabase();
    if (ok) { setState(emptyProviderState()); setStorageMessage(""); await reload(); await probe(); }
    return ok;
  }, [storageProblem, persistence, reload, probe]);

  const applyRestore = useCallback<ProviderController["applyRestore"]>(async preview => {
    const next = await update(current => { const restored = applyProviderPersonalRestore(current, preview.data, new Date().toISOString()); return restored === current ? current : { ...restored, revision: Math.max(restored.revision, current.revision + 1) }; }).catch(() => null);
    if (next) announce("provider.overlay.saved.v1", next);
    return next !== null;
  }, [update, announce]);

  return {
    ready, state, bridge, serverOwner, ownerLogin, ownerLogout, signInNotice, online, syncing, storageMessage, durable: persistence.durable, storage, storageProblem,
    serverDiagnostics: () => client.serverDiagnostics(),
    recheck: async () => { await probe(); },
    removePersonalCanvasData, startNewProviderStore, inspectRaw: inspectRawProviderData,
    exportPersonal: () => JSON.stringify(createProviderPersonalExport(state, new Date().toISOString()), null, 2),
    previewRestore: raw => previewProviderPersonalRestore(state, raw),
    applyRestore,
    verifyIntegrity: () => verifyProviderIntegrity(state),
    readUnreadableData: readRawProviderData,
    connect: () => window.location.assign(client.authorizationStartPath()),
    connectToken,
    disconnect, refresh, readPage, saveOverlay, resolve, setSettings, removeAllProviderData,
  };
}

export const ProviderContext = createContext<ProviderController | null>(null);

export function useProvider(): ProviderController {
  const value = useContext(ProviderContext);
  if (!value) throw new Error("ProviderContext is missing");
  return value;
}

const EMPTY_INDEX: ProviderViewIndex = projectWorkspace(initialSnapshot(), emptyProviderState()).index;
export const ProjectionIndexContext = createContext<ProviderViewIndex>(EMPTY_INDEX);

export function useProjectionIndex(): ProviderViewIndex {
  return useContext(ProjectionIndexContext);
}

/** 5.0.5.7: the source of the records on screen, resolved once by the app shell (domain/data-source.ts). */
export const DataSourceContext = createContext<DataSource | null>(null);
export function useDataSource(): DataSource | null {
  return useContext(DataSourceContext);
}
