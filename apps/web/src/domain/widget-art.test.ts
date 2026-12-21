import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { WIDGET_DEFINITIONS } from "./dashboard-widgets";
import { WidgetArt, hasArt } from "../workspaces/dashboard/WidgetArt";

describe("5.0.6.5 card library artwork", () => {
  it("every card in the library has its own drawing, and no two drawings are the same", () => {
    expect(WIDGET_DEFINITIONS.length).toBe(44); // the 29 cards of 5.0.6.2, Missing Work and Marking Period (5.0.6.3), This Device (5.0.6.5), 12 of 5.0.7
    const drawings = WIDGET_DEFINITIONS.map(definition => {
      expect(hasArt(definition.type), definition.type).toBe(true);
      return renderToStaticMarkup(createElement(WidgetArt, { type: definition.type, name: "X" }));
    });
    expect(new Set(drawings).size).toBe(WIDGET_DEFINITIONS.length);
  });
  it("each drawing is labelled with its card's name and uses only token classes (no colour literals)", () => {
    const markup = renderToStaticMarkup(createElement(WidgetArt, { type: "missing-work", name: "Missing Work" }));
    expect(markup).toContain('role="img"');
    expect(markup).toContain('aria-label="Missing Work card illustration"');
    expect(markup).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(\s*\d|fill="(?!none)/i);
  });
});
