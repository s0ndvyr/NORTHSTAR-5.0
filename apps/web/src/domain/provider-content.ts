import { safeExternalUrl } from "./external-links";
import type { ProviderLink } from "./provider-model";

/**
 * Untrusted provider content handling (NS-SEC-001, CANONICAL-ACADEMIC-DATA-MODEL.md 10.5 rule 10).
 *
 * Provider HTML (assignment descriptions, page bodies, event descriptions) is never rendered as HTML. It is reduced to
 * plain text plus a list of validated https links, so no provider markup, script, style, iframe or event handler can
 * reach the DOM. The CSP (script-src 'self', no unsafe-inline) remains a second line of defence.
 */

const DROP_WITH_CONTENT = /<(script|style|iframe|noscript|template|object|embed|svg|math|head)\b[\s\S]*?<\/\1\s*>/gi;
const BLOCK_BREAK = /<\s*(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/blockquote|\/pre|\/section|\/article|hr)\b[^>]*>/gi;
const LIST_ITEM = /<\s*li\b[^>]*>/gi;
const ANCHOR = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
const TAG = /<\/?[a-zA-Z][^>]*>/g;
const COMMENT = /<!--[\s\S]*?-->/g;
const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®", deg: "°", middot: "·", bull: "•" };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      // Control characters and lone surrogates are dropped rather than decoded.
      if (!Number.isFinite(code) || code < 32 || (code >= 0xd800 && code <= 0xdfff) || code > 0x10ffff) return "";
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

function attribute(attributes: string, name: string): string | null {
  const match = attributes.match(new RegExp("\\b" + name + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
  return match ? decodeEntities(match[2] ?? match[3] ?? match[4] ?? "") : null;
}

export interface SanitizedContent { text: string; links: ProviderLink[]; truncated: boolean }

/** Default cache bound for one provider text body (docs/5.0.1/DATA-LIFECYCLE-RETENTION-AND-RECOVERY.md, OD-501-03). */
export const MAX_PROVIDER_TEXT_CHARS = 20000;
const MAX_LINKS = 40;

export function sanitizeProviderHtml(html: unknown, maxChars = MAX_PROVIDER_TEXT_CHARS): SanitizedContent {
  if (typeof html !== "string" || !html) return { text: "", links: [], truncated: false };
  const links: ProviderLink[] = [];
  const seen = new Set<string>();
  let working = html.length > maxChars * 8 ? html.slice(0, maxChars * 8) : html;
  working = working.replace(COMMENT, " ").replace(DROP_WITH_CONTENT, " ");
  working = working.replace(ANCHOR, (_match, attributes: string, inner: string) => {
    const label = decodeEntities(inner.replace(TAG, " ")).replace(/\s+/g, " ").trim();
    const url = safeExternalUrl(attribute(attributes, "href"));
    if (url && !seen.has(url) && links.length < MAX_LINKS) { seen.add(url); links.push({ label: (label || url).slice(0, 200), url }); }
    return " " + inner + " ";
  });
  working = working.replace(LIST_ITEM, "\n• ").replace(BLOCK_BREAK, "\n").replace(TAG, " ");
  let text = decodeEntities(working)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[ \t\f\v\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const truncated = text.length > maxChars || working.length < html.length && html.length > maxChars * 8;
  if (text.length > maxChars) text = text.slice(0, maxChars).trimEnd() + "…";
  return { text, links, truncated };
}

/** A plain provider string (names, titles): tags removed, entities decoded, whitespace collapsed, length bounded. */
export function providerPlainText(value: unknown, max = 300): string | null {
  if (typeof value !== "string") return null;
  const text = decodeEntities(value.replace(TAG, " ")).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : null;
}

/**
 * A link the user may open in Canvas. It must be https AND on the connected tenant's origin, so a provider record
 * cannot turn an "Open in Canvas" button into a link to an arbitrary site.
 */
export function tenantUrl(value: unknown, tenantOrigin: string): string | null {
  const url = safeExternalUrl(typeof value === "string" ? value : null);
  if (!url) return null;
  return new URL(url).origin === tenantOrigin ? url : null;
}
