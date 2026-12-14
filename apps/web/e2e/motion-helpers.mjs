// Shared by the reduced-motion journeys (accessibility.pw.mjs, layouts.pw.mjs J97, developer-console.pw.mjs J130,
// foundation.pw.mjs J149+). Not a test file.
//
// 5.0.6.2 reduced-motion policy (docs/5.0.6/MOTION-FOUNDATION-5.0.6.2.md): with prefers-reduced-motion nothing moves,
// scales or resizes; short opacity and colour changes remain as the feedback. "Moves" means a geometric property is
// animated or transitioned: transform, translate, scale, rotate, a size, a position, margins/padding or a stroke dash.

/** Runs in the page: how one element is animated right now. */
export function motionOf(element) {
  const GEOMETRIC = ["all", "transform", "translate", "scale", "rotate", "width", "height", "min-width", "min-height", "max-width", "max-height", "top", "left", "right", "bottom", "inset", "margin", "padding", "stroke-dasharray", "stroke-dashoffset"];
  const style = getComputedStyle(element);
  const durations = style.transitionDuration.split(",").map(value => parseFloat(value) || 0);
  const properties = style.transitionProperty.split(",").map(value => value.trim());
  const movingTransitions = properties.filter((property, index) => durations[index % durations.length] > 0.001 && GEOMETRIC.some(name => property === name || property.startsWith(name + "-")));
  return {
    animation: style.animationName,
    animationDuration: Math.max(...style.animationDuration.split(",").map(value => parseFloat(value) || 0)),
    translate: style.translate, scale: style.scale, transform: style.transform,
    movingTransitions,
  };
}

/** True when the computed translate / scale / transform values describe no displacement at all. */
export function stationary({ translate, scale, transform }) {
  const still = value => value === "none" || /^(0px ?)+$/.test(value) || value === "1" || value === "1 1" || value === "matrix(1, 0, 0, 1, 0, 0)";
  return still(translate) && still(scale) && still(transform);
}

/** Runs in the page: elements whose transition moves something, or whose animation runs longer than a reduced fade. */
export function movingElements(limit = 10) {
  const GEOMETRIC = ["all", "transform", "translate", "scale", "rotate", "width", "height", "top", "left", "right", "bottom", "inset", "margin", "padding", "stroke-dasharray"];
  const found = [];
  for (const element of document.querySelectorAll("*")) {
    const style = getComputedStyle(element);
    const durations = style.transitionDuration.split(",").map(value => parseFloat(value) || 0);
    const properties = style.transitionProperty.split(",").map(value => value.trim());
    const moving = properties.filter((property, index) => durations[index % durations.length] > 0.001 && GEOMETRIC.some(name => property === name || property.startsWith(name + "-")));
    const animation = style.animationName !== "none" ? Math.max(...style.animationDuration.split(",").map(value => parseFloat(value) || 0)) : 0;
    if (moving.length || animation > 0.15) found.push(element.tagName + "." + String(element.className).trim().split(/\s+/).slice(0, 2).join(".") + (moving.length ? " transitions " + moving.join("/") : " animates " + animation + "s"));
    if (found.length >= limit) break;
  }
  return found;
}
