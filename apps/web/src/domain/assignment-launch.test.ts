import { describe, expect, it } from "vitest";
import { resolveAssignmentDestination } from "./assignment-destination";
import { assignmentLaunch, canvasAppLink, isAppleMobile } from "./assignment-launch";

const page = "https://nnps.instructure.com/courses/42/assignments/9001";
const fields = (extra: Partial<Parameters<typeof resolveAssignmentDestination>[0]> = {}) => ({ submissionTypes: ["online_upload"], externalToolUrl: null, htmlUrl: page, descriptionLinks: [], ...extra });

describe("5.0.6.5 assignment launch", () => {
  it("a Canvas assignment: the primary action is the Canvas app deep link to the same course and assignment; the browser gets the https page", () => {
    const launch = assignmentLaunch({ destination: resolveAssignmentDestination(fields()), sourceUrl: page, source: "canvas" });
    expect(launch).toEqual({ browser: page, app: "canvas-student://nnps.instructure.com/courses/42/assignments/9001", appName: "Canvas", unavailable: null });
  });
  it("an external tool opens through Canvas's page (never a forged tool launch); a quiz too", () => {
    expect(assignmentLaunch({ destination: resolveAssignmentDestination(fields({ submissionTypes: ["external_tool"], externalToolUrl: "https://assignments.google.com/x" })), sourceUrl: page, source: "canvas" }).app).toBe("canvas-student://nnps.instructure.com/courses/42/assignments/9001");
    expect(assignmentLaunch({ destination: resolveAssignmentDestination(fields({ submissionTypes: ["online_quiz"] })), sourceUrl: page, source: "canvas" }).browser).toBe(page);
  });
  it("a Google document from the official instructions opens through its own https link in both actions", () => {
    const doc = "https://docs.google.com/document/d/abc/edit";
    const launch = assignmentLaunch({ destination: resolveAssignmentDestination(fields({ descriptionLinks: [{ label: "Template", url: doc }] })), sourceUrl: page, source: "canvas" });
    expect(launch).toEqual({ browser: doc, app: doc, appName: "Google", unavailable: null });
  });
  it("paper work still opens the official Canvas page; no link at all is explained, never invented", () => {
    expect(assignmentLaunch({ destination: resolveAssignmentDestination(fields({ submissionTypes: ["on_paper"] })), sourceUrl: page, source: "canvas" }).browser).toBe(page);
    expect(assignmentLaunch({ destination: resolveAssignmentDestination(fields({ htmlUrl: null, submissionTypes: ["on_paper"] })), sourceUrl: null, source: "canvas" })).toMatchObject({ browser: null, app: null, unavailable: expect.stringMatching(/did not provide a link/) });
    expect(assignmentLaunch({ destination: null, sourceUrl: null, source: "demo" }).unavailable).toMatch(/Demo assignment/);
    expect(assignmentLaunch({ destination: null, sourceUrl: null, source: "northstar" }).unavailable).toMatch(/Your own NORTHSTAR assignment/);
  });
  it("deep links only for plain https pages on the Canvas host; unsafe addresses are refused", () => {
    expect(canvasAppLink("javascript:alert(1)", "nnps.instructure.com")).toBeNull();
    expect(canvasAppLink("https://evil.example/courses/1", "nnps.instructure.com")).toBeNull();
    expect(canvasAppLink(page + "?module_item_id=7", "NNPS.instructure.com")).toBe("canvas-student://nnps.instructure.com/courses/42/assignments/9001?module_item_id=7");
  });
  it("recognises iPad (including iPadOS reporting a Mac with touch) and iPhone; not a desktop", () => {
    expect(isAppleMobile({ userAgent: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)" })).toBe(true);
    expect(isAppleMobile({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 5 })).toBe(true);
    expect(isAppleMobile({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 0 })).toBe(false);
    expect(isAppleMobile({ userAgent: "Mozilla/5.0 (Windows NT 10.0)" })).toBe(false);
  });
});
