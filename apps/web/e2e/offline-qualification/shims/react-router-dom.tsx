// QUALIFICATION STAND-IN for react-router-dom (not installable offline). Implements only the APIs App.tsx uses.
import { Children, createContext, isValidElement, useContext, useSyncExternalStore, type ReactElement, type ReactNode, type MouseEvent } from "react";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); window.addEventListener("popstate", fn); return () => { listeners.delete(fn); window.removeEventListener("popstate", fn); }; };
const snap = () => window.location.pathname + window.location.search;
function navigateTo(to: string, replace = false) { const url = new URL(to, window.location.origin + window.location.pathname); if (replace) history.replaceState(null, "", url.pathname + url.search); else history.pushState(null, "", url.pathname + url.search); listeners.forEach(fn => fn()); }
function useUrl() { const s = useSyncExternalStore(subscribe, snap); return new URL(s, window.location.origin); }
export function BrowserRouter({ children }: { children: ReactNode }) { return <>{children}</>; }
export function useLocation() { const u = useUrl(); return { pathname: u.pathname, search: u.search, hash: "", state: null, key: u.pathname + u.search }; }
export function useNavigate() { return (to: string | number) => { if (typeof to === "number") history.go(to); else navigateTo(to); }; }
const Params = createContext<Record<string, string>>({});
export function useParams() { return useContext(Params); }
export function useSearchParams(): [URLSearchParams, (next: Record<string, string> | URLSearchParams) => void] { const u = useUrl(); return [u.searchParams, next => { const p = new URLSearchParams(next as Record<string, string>).toString(); navigateTo(u.pathname + (p ? "?" + p : ""), false); }]; }
function match(pattern: string, pathname: string): Record<string, string> | null { if (pattern === "*") return {}; const a = pattern.split("/").filter(Boolean), b = pathname.split("/").filter(Boolean); if (a.length !== b.length) return null; const out: Record<string, string> = {}; for (let i = 0; i < a.length; i++) { if (a[i].startsWith(":")) out[a[i].slice(1)] = decodeURIComponent(b[i]); else if (a[i] !== b[i]) return null; } return out; }
export function Route(_: { path: string; element: ReactNode }) { return null; }
export function Routes({ children }: { children: ReactNode }) { const { pathname } = useLocation(); for (const child of Children.toArray(children)) { if (!isValidElement(child)) continue; const props = (child as ReactElement<{ path: string; element: ReactNode }>).props; const p = match(props.path, pathname); if (p) return <Params.Provider value={p}>{props.element}</Params.Provider>; } return null; }
type NavProps = { to: string; end?: boolean; className?: string | ((s: { isActive: boolean }) => string); children?: ReactNode; [k: string]: unknown };
export function NavLink({ to, end, className, children, ...rest }: NavProps) { const { pathname } = useLocation(); const target = new URL(to, window.location.origin).pathname; const isActive = end || target === "/" ? pathname === target : pathname === target || pathname.startsWith(target + "/"); const cls = typeof className === "function" ? className({ isActive }) : [className, isActive ? "active" : ""].filter(Boolean).join(" "); return <a {...rest} href={to} className={cls || undefined} aria-current={isActive ? "page" : undefined} onClick={(e: MouseEvent<HTMLAnchorElement>) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); navigateTo(to); }}>{children}</a>; }
export const Link = NavLink;
