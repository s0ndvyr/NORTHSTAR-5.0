/**
 * NORTHSTAR Content-Security-Policy builder (NSX-025, docs/5.0.0/CSP-SECURITY-ASSESSMENT.md sections 3 and 6).
 * Pure and dependency-free so it can be unit-tested and imported by vite.config.ts. The policy is injected only into
 * build output and only when NORTHSTAR_CSP=enforce; the dev server and the default production build are unchanged.
 */
export type CspDirectives = Record<string, string[]>;

export const GOOGLE_FONT_STYLES = "https://fonts.googleapis.com";
export const GOOGLE_FONT_FILES = "https://fonts.gstatic.com";

export function northstarCspDirectives(options: { selfHostedFonts?: boolean } = {}): CspDirectives {
  // 5.0.6.2: fonts are self-hosted (public/fonts), so the Google origins are only allowed when explicitly requested.
  const fonts = (options.selfHostedFonts ?? true) ? { style: ["'self'"], font: ["'self'"] } : { style: ["'self'", GOOGLE_FONT_STYLES], font: [GOOGLE_FONT_FILES] };
  return {
    "default-src": ["'none'"],
    "script-src": ["'self'"],
    "style-src": fonts.style,
    "font-src": fonts.font,
    "img-src": ["'self'", "data:"],
    "connect-src": ["'self'"],
    "manifest-src": ["'self'"],
    "worker-src": ["'self'"],
    "base-uri": ["'none'"],
    "form-action": ["'none'"],
    "object-src": ["'none'"],
  };
}

/** Rejects policies that would weaken the guarantees in the assessment. Returns the list of problems (empty = valid). */
export function auditCspDirectives(directives: CspDirectives): string[] {
  const problems: string[] = [];
  const all = Object.entries(directives);
  for (const [name, sources] of all) {
    if (!/^[a-z-]+$/.test(name)) problems.push("invalid directive name " + name);
    for (const source of sources) {
      if (source === "*" || /^(https?:|wss?:)?\/\/\*/.test(source) || source === "https:" || source === "http:") problems.push(name + " allows a wildcard source " + source);
      if (/[;,\s]/.test(source)) problems.push(name + " has a malformed source " + JSON.stringify(source));
    }
  }
  const script = directives["script-src"] ?? directives["default-src"] ?? [];
  if (script.includes("'unsafe-inline'") || script.includes("'unsafe-eval'")) problems.push("script-src allows inline or eval");
  for (const required of ["default-src", "object-src", "base-uri"]) if (!directives[required]) problems.push("missing " + required);
  if (directives["object-src"] && directives["object-src"].join(" ") !== "'none'") problems.push("object-src must be 'none'");
  if (directives["base-uri"] && directives["base-uri"].join(" ") !== "'none'") problems.push("base-uri must be 'none'");
  for (const headerOnly of ["frame-ancestors", "report-uri", "report-to", "sandbox"]) if (directives[headerOnly]) problems.push(headerOnly + " is ignored in a <meta> policy");
  return problems;
}

export function serializeCsp(directives: CspDirectives): string {
  const problems = auditCspDirectives(directives);
  if (problems.length) throw new Error("Refusing to build an unsafe CSP: " + problems.join("; "));
  return Object.entries(directives).map(([name, sources]) => name + " " + sources.join(" ")).join("; ");
}

/** Inserts the meta policy as the first element of <head>, so it governs everything after it. Idempotent. */
export function injectCspMeta(html: string, policy: string): string {
  if (html.includes('http-equiv="Content-Security-Policy"')) return html;
  const escaped = policy.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  if (!/<head[^>]*>/i.test(html)) throw new Error("index.html has no <head>");
  return html.replace(/<head[^>]*>/i, match => match + '\n    <meta http-equiv="Content-Security-Policy" content="' + escaped + '" />');
}
