/**
 * Archive-first persisted-text migration procedure (NSX-030, V1-TO-V2-MIGRATION-SPECIFICATION.md section 5).
 *
 * WIRED IN 5.0.2 (academic-repository.ts upgradeStoredWorkspace), and reachable only when the O-2 gate is open
 * (data-upgrade-gate.ts). It operates only on an injected text store and an injected conversion, so it is tested without
 * a browser and never touches IndexedDB attachment bytes (BR-6).
 */
export interface TextStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface MigrationPlan {
  storageKey: string;
  premigrationKey: string;
  /** Pure conversion of the exact stored text; returns null when the text is not a convertible source. */
  convert(sourceText: string): string | null;
  /** True only if the converted text is valid and downgrades back to the source (reversibility check). */
  verify(convertedText: string, sourceText: string): boolean;
}

export type MigrationOutcome =
  | "nothing-to-migrate"
  | "not-convertible"
  | "verification-failed"
  | "archive-failed"
  | "write-failed"
  | "restored-after-failed-readback"
  /** Worst case: the original could not be written back; the exact text remains under premigrationKey. */
  | "restore-failed"
  | "migrated";

function tryWrite(store: TextStore, key: string, value: string): boolean {
  try {
    store.setItem(key, value);
    return store.getItem(key) === value;
  } catch {
    return false;
  }
}

/** Every failure outcome leaves the original text readable under storageKey. */
export function runMigration(store: TextStore, plan: MigrationPlan): MigrationOutcome {
  const source = store.getItem(plan.storageKey);
  if (source === null) return "nothing-to-migrate";
  const converted = plan.convert(source);
  if (converted === null) return "not-convertible";
  if (!plan.verify(converted, source)) return "verification-failed";
  if (!tryWrite(store, plan.premigrationKey, source)) return "archive-failed";
  if (!tryWrite(store, plan.storageKey, converted)) {
    // A failed, partial or unverifiable write must not leave anything but the original in place.
    if (store.getItem(plan.storageKey) === source) return "write-failed";
    if (tryWrite(store, plan.storageKey, source)) return "restored-after-failed-readback";
    return "restore-failed";
  }
  return "migrated";
}

/** Returns the exact original text written back, or null when there is no pre-migration copy or the write failed. */
export function restorePremigration(store: TextStore, plan: Pick<MigrationPlan, "storageKey" | "premigrationKey">): string | null {
  const original = store.getItem(plan.premigrationKey);
  if (original === null) return null;
  return tryWrite(store, plan.storageKey, original) ? original : null;
}
