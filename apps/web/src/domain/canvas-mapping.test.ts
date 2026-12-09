import { describe, expect, it } from "vitest";
import { createFixtureDataset, FIXTURE_TENANT_ORIGIN, FIXTURE_TENANT_SCOPE, IDS } from "../../server/fixtures/canvas-fixture-data";
import { idString, instant, mapCanvasPage, ProviderSchemaError } from "./canvas-mapping";
import { sanitizeProviderHtml, tenantUrl } from "./provider-content";
import { validateReadRequest, scopeKeyOf } from "./canvas-resources";
import { FIELD_AUTHORITY_MATRIX, authorityOf, OVERLAY_FIELDS } from "./field-authority-matrix";
import { PROVIDER_ENTITY_TYPES } from "./provider-model";

const context = { tenantScope: FIXTURE_TENANT_SCOPE, tenantOrigin: FIXTURE_TENANT_ORIGIN };
const now = new Date("2026-11-29T15:00:00Z");
const data = createFixtureDataset(now);

describe("Canvas -> canonical mapping of untrusted provider data (NS-CAN-001, NS-SEC-001)", () => {
  it("keeps 64-bit IDs as strings and rejects numbers that already lost precision", () => {
    expect(idString("1000000000000000101")).toBe("1000000000000000101");
    expect(idString(123)).toBe("123");
    expect(idString(1000000000000000101)).toBeNull();
    expect(idString("12a")).toBeNull();
    const page = mapCanvasPage({ resource: "courses", params: {} }, [{ id: 1000000000000000101, name: "Unsafe", course_code: "X" }], context);
    expect(page.objects).toEqual([]);
    expect(page.rejected).toBe(1);
    expect(page.identityIncomplete).toBe(true);
  });

  it("normalizes zoned timestamps to UTC and leaves zone-less timestamps unknown", () => {
    expect(instant("2026-12-01T05:59:00-06:00")).toBe("2026-12-01T11:59:00.000Z");
    expect(instant("2026-12-01T05:59:00Z")).toBe("2026-12-01T05:59:00.000Z");
    expect(instant("2026-12-01T05:59:00")).toBeNull();
    expect(instant("tomorrow")).toBeNull();
  });

  it("reduces provider HTML to text: no script, style, iframe, handler or javascript: link survives", () => {
    const result = sanitizeProviderHtml(data.assignments[IDS.bio][0].description);
    expect(result.text).toContain("Write up your enzyme kinetics lab.");
    expect(result.text).toContain("• Introduction & hypothesis");
    expect(result.text).not.toMatch(/alert|color:red|onerror|iframe|evil/);
    expect(result.links).toEqual([{ label: "lab guide", url: "https://example.org/lab-guide" }]);
    expect(sanitizeProviderHtml("&#0;&#x1F600;&lt;b&gt;").text).toBe("😀<b>");
    expect(sanitizeProviderHtml("a".repeat(30), 10)).toMatchObject({ text: "aaaaaaaaaa…", truncated: true });
  });

  it("maps an assignment with null-preserving optional fields and descriptive-only submission types", () => {
    const page = mapCanvasPage({ resource: "assignments", params: { course: IDS.bio } }, data.assignments[IDS.bio], context);
    const proposal = page.objects.find(item => item.externalRef.externalId === "1000000000000000204");
    expect(proposal?.entityType).toBe("assignment");
    if (proposal?.entityType !== "assignment") throw new Error("type");
    expect(proposal.fields.dueAt).toBeNull();
    expect(proposal.fields.pointsPossible).toBeNull();
    expect(proposal.fields.externalToolUrl).toBe("https://tool.simulated.northstar.invalid/launch");
    const lab = page.objects.find(item => item.externalRef.externalId === "1000000000000000201");
    if (lab?.entityType !== "assignment") throw new Error("type");
    expect(lab.fields.rubric?.map(item => item.description)).toEqual(["Data analysis", "Writing quality"]);
    expect(lab.externalRef.sourceUrl).toBe(FIXTURE_TENANT_ORIGIN + "/courses/" + IDS.bio + "/assignments/1000000000000000201");
  });

  it("rejects an assignment that claims a different course than the scope it was read in", () => {
    const page = mapCanvasPage({ resource: "assignments", params: { course: IDS.bio } }, [{ ...data.assignments[IDS.hist][0] }], context);
    expect(page.objects).toEqual([]);
    expect(page.rejected).toBe(1);
    expect(page.seenExternalIds).toEqual(["1000000000000000301"]);
  });

  it("maps read-only submission state, feedback and rubric assessment without inventing values", () => {
    const page = mapCanvasPage({ resource: "submissions", params: { course: IDS.bio } }, data.submissions[IDS.bio], context);
    const graded = page.objects.find(item => item.externalRef.externalId === "1000000000000000602");
    if (graded?.entityType !== "submission-state") throw new Error("type");
    expect(graded.fields).toMatchObject({ workflowState: "graded", score: 18, missing: false });
    expect(graded.fields.comments[0].text).toBe("Great work on question 4. Review the Michaelis–Menten derivation.");
    expect(graded.fields.rubricAssessment).toEqual([{ criterionId: "_p1", points: 14, comments: "One sign error in 3b." }, { criterionId: "_p2", points: 4, comments: "" }]);
    const unsubmitted = page.objects.find(item => item.externalRef.externalId === "1000000000000000601");
    if (unsubmitted?.entityType !== "submission-state") throw new Error("type");
    expect(unsubmitted.fields.score).toBeNull();
    expect(unsubmitted.fields.submittedAt).toBeNull();
  });

  it("never stores a signed file download URL", () => {
    const page = mapCanvasPage({ resource: "files", params: { course: IDS.bio } }, data.files[IDS.bio], context);
    expect(JSON.stringify(page.objects)).not.toContain("verifier");
    const first = page.objects[0];
    if (first.entityType !== "file") throw new Error("type");
    expect(first.fields.htmlUrl).toBe(FIXTURE_TENANT_ORIGIN + "/courses/" + IDS.bio + "/files/1000000000000000801");
  });

  it("keeps unknown module item types as Unknown (disclosed), and asks for items Canvas did not inline", () => {
    const modules = mapCanvasPage({ resource: "modules", params: { course: IDS.bio } }, data.modules[IDS.bio], context);
    expect(modules.moduleItemFollowUps).toEqual(["802"]);
    const items = mapCanvasPage({ resource: "module-items", params: { course: IDS.bio, module: "802" } }, data.moduleItems["802"], context);
    const unknown = items.objects.find(item => item.externalRef.externalId === "8202");
    if (unknown?.entityType !== "module-item") throw new Error("type");
    expect(unknown.fields).toMatchObject({ itemType: "Unknown", rawType: "Hologram" });
  });

  it("treats a page that is not the expected shape as a schema failure", () => {
    expect(() => mapCanvasPage({ resource: "pages", params: { course: IDS.bio } }, { unexpected: true }, context)).toThrow(ProviderSchemaError);
  });

  it("only treats links on the connected tenant as Canvas links", () => {
    expect(tenantUrl(FIXTURE_TENANT_ORIGIN + "/courses/1", FIXTURE_TENANT_ORIGIN)).toBe(FIXTURE_TENANT_ORIGIN + "/courses/1");
    expect(tenantUrl("https://evil.example/courses/1", FIXTURE_TENANT_ORIGIN)).toBeNull();
    expect(tenantUrl("http://canvas.simulated.northstar.invalid/x", FIXTURE_TENANT_ORIGIN)).toBeNull();
  });
});

describe("closed read vocabulary (NS-CAN-005)", () => {
  it("accepts exactly the allowed parameters", () => {
    expect(validateReadRequest({ resource: "assignments", params: { course: "123" } }).ok).toBe(true);
    expect(validateReadRequest({ resource: "assignments", params: {} }).ok).toBe(false);
    expect(validateReadRequest({ resource: "assignments", params: { course: "../../admin" } }).ok).toBe(false);
    expect(validateReadRequest({ resource: "assignments", params: { course: "1", module: "2" } }).ok).toBe(false);
    expect(validateReadRequest({ resource: "submit", params: {} }).ok).toBe(false);
    expect(validateReadRequest({ resource: "calendar-events", params: { contexts: Array.from({ length: 11 }, (_, i) => String(i)), startDate: "2026-01-01", endDate: "2026-02-01" } }).ok).toBe(false);
    expect(scopeKeyOf({ resource: "module-items", params: { course: "1", module: "2" } })).toBe("module-items/course:1/module:2");
  });
});

describe("field authority matrix (NS-CAI-004, CAI-DEC-03)", () => {
  it("has one row for every field the mapper produces, and every provider field is read-only", () => {
    const pages = [
      mapCanvasPage({ resource: "courses", params: {} }, data.courses, context),
      mapCanvasPage({ resource: "enrollments", params: {} }, data.enrollments, context),
      mapCanvasPage({ resource: "assignment-groups", params: { course: IDS.bio } }, data.assignmentGroups[IDS.bio], context),
      mapCanvasPage({ resource: "assignments", params: { course: IDS.bio } }, data.assignments[IDS.bio], context),
      mapCanvasPage({ resource: "submissions", params: { course: IDS.bio } }, data.submissions[IDS.bio], context),
      mapCanvasPage({ resource: "modules", params: { course: IDS.bio } }, data.modules[IDS.bio], context),
      mapCanvasPage({ resource: "pages", params: { course: IDS.bio } }, data.pages[IDS.bio], context),
      mapCanvasPage({ resource: "files", params: { course: IDS.bio } }, data.files[IDS.bio], context),
      mapCanvasPage({ resource: "calendar-events", params: { contexts: [IDS.bio], startDate: "2026-11-01", endDate: "2027-01-01" } }, data.calendarEvents, context),
    ];
    const seenTypes = new Set<string>();
    for (const page of pages) for (const object of page.objects) {
      seenTypes.add(object.entityType);
      for (const field of Object.keys(object.fields)) {
        const row = authorityOf(object.entityType, field);
        expect(row, object.entityType + "." + field).toBeDefined();
        expect(row?.authority).toBe("provider");
        expect(row?.editableInNorthstar).toBe(false);
      }
    }
    expect([...seenTypes].sort()).toEqual([...PROVIDER_ENTITY_TYPES].sort());
  });

  it("overlay fields are NORTHSTAR-owned, editable and never overwritten by provider refresh", () => {
    for (const field of OVERLAY_FIELDS) expect(authorityOf("overlay", field)).toMatchObject({ authority: "northstar", editableInNorthstar: true, reconcile: "never-overwritten-by-provider" });
    expect(FIELD_AUTHORITY_MATRIX.filter(row => row.authority === "derived").every(row => !row.editableInNorthstar)).toBe(true);
    expect(authorityOf("submission-state", "score")?.sensitivity).toBe("academic-record");
  });
});

describe("5.0.3 overlay fields are all in the field authority matrix", () => {
  it("every field the overlay validator accepts is a NORTHSTAR-owned matrix row (and no other field is accepted)", async () => {
    const { OVERLAY_ALLOWED_FIELDS, validateOverlayPatch } = await import("./provider-store");
    for (const [type, fields] of Object.entries(OVERLAY_ALLOWED_FIELDS)) {
      for (const field of fields) expect(OVERLAY_FIELDS, type + "." + field).toContain(field);
      // Negative control: an official field of the same entity is refused.
      expect(validateOverlayPatch(type as never, { title: "x" }).ok).toBe(false);
    }
  });
});
