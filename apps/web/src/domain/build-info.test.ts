import { describe, expect, it } from "vitest";
import { buildBadgeLabel, resolveBuildIdentity } from "./build-info";

const A = "e4f31cc32cd7ec0f61941e239a8c482373cb3983";
const B = "71dced09382d8e9edaa304d028f3b32f2d34bc82";
const AT = "2026-11-28T00:00:00.000Z";

describe("preview identity", () => {
  it("uses the Cloudflare Pages commit and branch on Pages, and never reports a Pages build as dirty", () => {
    const info = resolveBuildIdentity("5.0.0", { CF_PAGES: "1", CF_PAGES_COMMIT_SHA: A, CF_PAGES_BRANCH: "northstar-5.0.0-development" }, { commit: B, dirty: true }, AT);
    expect(info).toEqual({ version: "5.0.0", channel: "development-preview", commit: A, branch: "northstar-5.0.0-development", dirty: false, builtAt: AT, source: "Cloudflare Pages" });
  });

  it("in GitHub Actions names the checked-out commit, not the merge ref, and the pull-request branch", () => {
    const info = resolveBuildIdentity("5.0.0", { GITHUB_ACTIONS: "true", GITHUB_SHA: B, GITHUB_HEAD_REF: "northstar-5.0.0-development" }, { commit: A, branch: "HEAD" }, AT);
    expect([info.commit, info.branch, info.source]).toEqual([A, "northstar-5.0.0-development", "GitHub Actions"]);
    expect(resolveBuildIdentity("5.0.0", { GITHUB_ACTIONS: "true", GITHUB_SHA: B }, {}, AT).commit).toBe(B);
  });

  it("in a Codespace reports the Git HEAD, the branch and uncommitted changes", () => {
    const info = resolveBuildIdentity("5.0.0", { CODESPACES: "true" }, { commit: A, branch: "northstar-5.0.0-development", dirty: true }, AT);
    expect([info.source, info.commit, info.dirty]).toEqual(["GitHub Codespace", A, true]);
    expect(buildBadgeLabel(info)).toBe("PREVIEW · 5.0.0 · e4f31cc + LOCAL CHANGES");
    expect(buildBadgeLabel({ ...info, dirty: false })).toBe("PREVIEW · 5.0.0 · e4f31cc");
  });

  it("rejects malformed values instead of displaying them, and says unknown when nothing is known", () => {
    const info = resolveBuildIdentity("5.0.0", { CF_PAGES: "1", CF_PAGES_COMMIT_SHA: "<script>", CF_PAGES_BRANCH: "a b" }, { branch: "x\"y" }, AT);
    expect([info.commit, info.branch, info.source, info.channel]).toEqual(["unknown", "unknown", "unknown", "development-preview"]);
    expect(buildBadgeLabel(info)).toBe("PREVIEW · 5.0.0 · unknown");
  });
});
