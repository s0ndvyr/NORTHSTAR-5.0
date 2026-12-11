import { describe, expect, it } from "vitest";
import { routeTemplate } from "./instrumentation";

describe("diagnostic route templates for the course workspace (5.0.6.1)", () => {
  it("keep the tab name and never the course id", () => {
    
    for (const tab of ["overview", "work", "calendar", "grades", "materials", "notes"]) expect(routeTemplate("/courses/canvas-course-77/" + tab)).toBe("/courses/:id/" + tab);
    expect(routeTemplate("/courses/canvas-course-77")).toBe("/courses/:id");
    expect(routeTemplate("/assignments/a-1")).toBe("/assignments/:id");
  });
});
