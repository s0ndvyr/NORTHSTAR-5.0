// Shared WCAG 2.x contrast measurement for the accessibility journey (NSX-021, NS-UX-003). Runs inside the page.
export const ROUTES = ["/", "/assignments", "/courses", "/calendar", "/planner", "/schedule", "/study", "/gradebook", "/review", "/resources", "/ai", "/settings", "/integrations/canvas"];

/** Returns failing and uncertain text elements. Each failing element gets data-contrast-id for CDP lookups. */
export function measureContrast() {
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, bottom) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
  const background = el => {
    const layers = []; let uncertain = false;
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      // body/html carry a <=12% alpha decorative radial gradient over a solid base; their base colour is used.
      if (cs.backgroundImage !== "none" && e !== document.body && e !== document.documentElement) uncertain = true;
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (const layer of layers.reverse()) base = blend(layer, base);
    return { bg: base, uncertain };
  };
  const failing = [], uncertain = [];
  let n = 0;
  for (const el of document.querySelectorAll("body *")) {
    const text = [...el.childNodes].filter(node => node.nodeType === 3).map(node => node.textContent.trim()).join(" ").trim();
    if (!text) continue;
    const rect = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    if (rect.width === 0 || rect.height === 0 || cs.visibility === "hidden" || el.closest('[aria-hidden="true"]')) continue;
    // WCAG 1.4.3 exempts inactive (disabled) user-interface components.
    if (el.closest(":disabled, [aria-disabled='true']")) continue;
    let opacity = 1; for (let e = el; e; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity);
    if (opacity === 0) continue;
    const fg0 = parse(cs.color); if (!fg0) continue;
    const { bg, uncertain: unsure } = background(el);
    const fg = blend({ ...fg0, a: fg0.a * opacity }, bg);
    const L1 = lum(fg), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    if (ratio >= need) continue;
    const item = { text: text.slice(0, 40), ratio: Math.round(ratio * 100) / 100, need, color: cs.color, opacity: Math.round(opacity * 100) / 100, bg: [bg.r, bg.g, bg.b].map(Math.round) };
    if (unsure) { el.setAttribute("data-contrast-sample", String(n++)); uncertain.push({ ...item, id: n - 1, fg: [fg0.r, fg0.g, fg0.b], fgAlpha: fg0.a * opacity }); continue; }
    el.setAttribute("data-contrast-id", String(n++));
    failing.push({ ...item, id: n - 1 });
  }
  return { failing, uncertain };
}

/**
 * For text over gradients or images: hide the text, screenshot the element's box, and find the background pixel that
 * gives the WORST contrast with the text colour (ignoring the outer 2px and the extreme 2% of pixels as edge/antialias).
 */
export async function sampleGradientContrast(page, item) {
  const element = page.locator(`[data-contrast-sample="${item.id}"]`);
  await element.evaluate(el => { el.dataset.prevColor = el.style.color; el.style.setProperty("color", "transparent", "important"); el.style.setProperty("text-shadow", "none", "important"); });
  // Sample the pixels behind the text itself (the union of its text rectangles), not the element's whole box: since the
  // Experience Transformation, buttons are pills, and the page showing through their rounded corners is not behind any text.
  await element.scrollIntoViewIfNeeded();
  const clip = await element.evaluate(el => {
    const box = el.getBoundingClientRect();
    const rects = [];
    for (const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); walker.nextNode();) {
      if (!walker.currentNode.textContent.trim()) continue;
      const range = document.createRange(); range.selectNodeContents(walker.currentNode); rects.push(...range.getClientRects());
    }
    rects.splice(0, rects.length, ...rects.filter(r => r.width > 0 && r.height > 0 && r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom));
    if (!rects.length) return null;
    const left = Math.min(...rects.map(r => r.left)), top = Math.min(...rects.map(r => r.top)), right = Math.max(...rects.map(r => r.right)), bottom = Math.max(...rects.map(r => r.bottom));
    return { x: left, y: top, width: right - left, height: bottom - top };
  });
  const png = clip && clip.width >= 6 && clip.height >= 6 ? await page.screenshot({ clip, animations: "disabled", scale: "css" }) : await element.screenshot({ animations: "disabled", scale: "css" });
  await element.evaluate(el => { el.style.removeProperty("text-shadow"); el.style.color = el.dataset.prevColor; });
  return page.evaluate(async ({ b64, fg, alpha, need }) => {
    const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
    const canvas = document.createElement("canvas"); canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext("2d"); ctx.drawImage(img, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, img.width, img.height);
    const lum = (r, g, b) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const ratios = [];
    for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) {
      const i = (y * width + x) * 4; const r = data[i], g = data[i + 1], b = data[i + 2];
      const t = [0, 1, 2].map(k => fg[k] * alpha + [r, g, b][k] * (1 - alpha));
      const L1 = lum(...t), L2 = lum(r, g, b); ratios.push((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05));
    }
    ratios.sort((a, b) => a - b);
    const worst = ratios.length ? ratios[Math.floor(ratios.length * 0.02)] : 0;
    return { worst: Math.round(worst * 100) / 100, need, pass: worst >= need };
  }, { b64: png.toString("base64"), fg: item.fg, alpha: item.fgAlpha, need: item.need });
}

/**
 * WCAG 2.2 SC 2.5.8 (AA) target size: standalone interactive targets must be at least 24x24 CSS px. A form control's
 * target includes its wrapping <label>; links inside running text are exempt (the SC's inline exception).
 */
export function findSmallTargets() {
  const small = [];
  for (const element of document.querySelectorAll("button, a[href], select, input:not([type=hidden]), textarea, [role=button], [tabindex='0']")) {
    let rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height || getComputedStyle(element).visibility === "hidden") continue;
    const label = element.closest("label");
    if (label) { const r = label.getBoundingClientRect(); rect = { width: Math.max(rect.width, r.width), height: Math.max(rect.height, r.height) }; }
    if (element.tagName === "A") {
      const parent = element.parentElement;
      const siblingText = [...parent.childNodes].some(node => node !== element && node.nodeType === 3 && node.textContent.trim());
      if (siblingText && /^(P|SMALL|LI|SPAN)$/.test(parent.tagName)) continue;
    }
    if (rect.width < 24 || rect.height < 24) small.push(`${element.tagName.toLowerCase()} "${(element.getAttribute("aria-label") || element.textContent || element.getAttribute("placeholder") || "").trim().slice(0, 30)}" ${Math.round(rect.width)}x${Math.round(rect.height)}`);
  }
  return [...new Set(small)];
}
