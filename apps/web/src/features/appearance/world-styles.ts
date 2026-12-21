import type { WorldId } from "../../domain/worlds";
import nebula from "../../worlds/nebula.css?url";
import ember from "../../worlds/ember.css?url";
import glass from "../../worlds/glass.css?url";
import frost from "../../worlds/frost.css?url";
import aurora from "../../worlds/aurora.css?url";
import light from "../../worlds/light.css?url";

/**
 * On-demand Theme World stylesheets (5.0.6.8, owner decision D-5068-02, audit D-4).
 *
 * Midnight is the base design, so it ships with the app. Each other world is one stylesheet holding its tokens and its
 * own shell. A world is fetched only when it is chosen, or when Settings shows the world gallery. The build lists every
 * world file in index.html with an inert rel (vite.config.ts, northstarOnDemandAssets), so the service worker precaches and
 * pins them, and switching world works offline. A loaded world stays loaded: every rule in it is scoped to its own
 * [data-theme], so it never affects another world.
 */
export const WORLD_STYLESHEETS: Readonly<Record<WorldId, string | null>> = { midnight: null, nebula, ember, glass, frost, aurora, light };

const pending = new Map<WorldId, Promise<void>>();

/** Resolves once the world's stylesheet has applied, or failed to load (the app then shows the base design rather than waiting). */
export function loadWorldStyles(world: WorldId): Promise<void> {
  const href = WORLD_STYLESHEETS[world];
  if (!href || typeof document === "undefined") return Promise.resolve();
  const existing = pending.get(world);
  if (existing) return existing;
  const promise = new Promise<void>(resolve => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.world = world;
    link.addEventListener("load", () => resolve(), { once: true });
    link.addEventListener("error", () => { pending.delete(world); resolve(); }, { once: true });
    document.head.append(link);
  });
  pending.set(world, promise);
  return promise;
}

/** Waits for the world, but never longer than `limitMs`: a slow or failed fetch must not keep NORTHSTAR blank. */
export function loadWorldStylesWithin(world: WorldId, limitMs: number): Promise<void> {
  return Promise.race([loadWorldStyles(world), new Promise<void>(resolve => setTimeout(resolve, limitMs))]);
}

/** Every world, for the Settings gallery (each preview renders in its own world). */
export function loadAllWorldStyles(): Promise<void> {
  return Promise.all((Object.keys(WORLD_STYLESHEETS) as WorldId[]).map(loadWorldStyles)).then(() => undefined);
}
