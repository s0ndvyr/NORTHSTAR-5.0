/**
 * Preview identity (Phase 5.0.0, owner directive 2026-11-28). Every build says which NORTHSTAR version and commit it
 * is and that it is a development preview, never production. The values are fixed at build time by vite.config.ts
 * (`define: { __NORTHSTAR_BUILD__ }`) from the hosting environment or the Git checkout; nothing is fetched at runtime.
 */
export type BuildSource = "Cloudflare Pages" | "GitHub Actions" | "GitHub Codespace" | "Git checkout" | "unknown";

export interface BuildInfo {
  version: string;
  /** Always a preview in Phase 5.0.0: no production hosting target is chosen (D-4, deferred to 5.0.6). */
  channel: "development-preview";
  /** Full 40-character commit SHA, or "unknown". */
  commit: string;
  branch: string;
  /** True when the working tree had uncommitted changes when the build (or dev server) started. */
  dirty: boolean;
  builtAt: string;
  source: BuildSource;
}

export interface BuildEnvironment {
  CF_PAGES?: string;
  CF_PAGES_COMMIT_SHA?: string;
  CF_PAGES_BRANCH?: string;
  GITHUB_ACTIONS?: string;
  GITHUB_SHA?: string;
  GITHUB_HEAD_REF?: string;
  GITHUB_REF_NAME?: string;
  CODESPACES?: string;
}

export interface GitState { commit?: string; branch?: string; dirty?: boolean }

const SHA = /^[0-9a-f]{40}$/;
const cleanCommit = (value: string | undefined) => { const v = (value ?? "").trim().toLowerCase(); return SHA.test(v) ? v : undefined; };
const cleanBranch = (value: string | undefined) => { const v = (value ?? "").trim(); return /^[\w./-]{1,100}$/.test(v) && v !== "HEAD" ? v : undefined; };

/**
 * Pure: decides the build identity. The commit is the one actually built: Cloudflare Pages' own value, otherwise the
 * Git checkout's HEAD (in GitHub Actions this is the checked-out pull-request head, not the merge ref), otherwise
 * GITHUB_SHA. The working tree is reported dirty only from Git.
 */
export function resolveBuildIdentity(version: string, env: BuildEnvironment, git: GitState, builtAt: string): BuildInfo {
  const onPages = env.CF_PAGES === "1";
  const onActions = env.GITHUB_ACTIONS === "true";
  const source: BuildSource = onPages ? "Cloudflare Pages" : onActions ? "GitHub Actions" : env.CODESPACES === "true" ? "GitHub Codespace" : "Git checkout";
  const commit = (onPages ? cleanCommit(env.CF_PAGES_COMMIT_SHA) : undefined) ?? cleanCommit(git.commit) ?? (onActions ? cleanCommit(env.GITHUB_SHA) : undefined);
  if (!commit) return { version, channel: "development-preview", commit: "unknown", branch: "unknown", dirty: false, builtAt, source: "unknown" };
  const branch = (onPages ? cleanBranch(env.CF_PAGES_BRANCH) : undefined) ?? cleanBranch(git.branch)
    ?? (onActions ? cleanBranch(env.GITHUB_HEAD_REF) ?? cleanBranch(env.GITHUB_REF_NAME) : undefined) ?? "detached";
  const fromGit = commit === cleanCommit(git.commit);
  return { version, channel: "development-preview", commit, branch, dirty: fromGit && git.dirty === true, builtAt, source };
}

export const shortCommit = (info: BuildInfo) => (info.commit === "unknown" ? "unknown" : info.commit.slice(0, 7));

/** One-line label shown on every screen. */
export function buildBadgeLabel(info: BuildInfo): string {
  return `PREVIEW · ${info.version} · ${shortCommit(info)}${info.dirty ? " + LOCAL CHANGES" : ""}`;
}

/**
 * Service-worker build ID: unique per build, so every deployment registers a new worker (public/sw.js derives its
 * cache name from it). Characters are limited to the set sw.js accepts. A build with no known time or commit still
 * gets a stable, valid ID.
 */
export function serviceWorkerBuildId(info: BuildInfo): string {
  const stamp = info.builtAt.replace(/[^0-9]/g, "").slice(0, 14) || "0";
  const id = `${info.version}-${shortCommit(info)}${info.dirty ? "-dirty" : ""}-${stamp}`;
  return id.replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 80);
}

declare const __NORTHSTAR_BUILD__: BuildInfo | undefined;

/**
 * The identity of the running build. Without a build-time value (domain tests only) the version is "unknown" rather than
 * a number that could be mistaken for a real version (docs/VERSIONING-POLICY.md: no stale version literal anywhere).
 */
export const BUILD_INFO: BuildInfo = typeof __NORTHSTAR_BUILD__ !== "undefined" && __NORTHSTAR_BUILD__
  ? __NORTHSTAR_BUILD__
  : resolveBuildIdentity("unknown", {}, {}, "unknown");
