declare module "react" {
  export function useState<T>(init: T | (() => T)): [T, (v: T | ((prev: T) => T)) => void];
  export function useState<T = undefined>(): [T | undefined, (v: T | undefined | ((prev: T | undefined) => T | undefined)) => void];
  export function useCallback<T extends (...args: any[]) => any>(fn: T, deps: readonly unknown[]): T;
  export function useEffect(fn: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useMemo<T>(fn: () => T, deps: readonly unknown[]): T;
  export function useRef<T>(init: T): { current: T };
  export type FormEvent<T = any> = { preventDefault(): void; currentTarget: T; target: any };
  export type ChangeEvent<T = any> = { target: T & { files?: FileList | null; value: string } };
  export type KeyboardEvent<T = any> = { key: string; preventDefault(): void; shiftKey: boolean; currentTarget: T; target: any };
  export type ReactNode = any;
  const React: any; export default React;
  export const StrictMode: any;
}
declare module "react-dom/client" { const x: any; export default x; }
declare module "react/jsx-runtime" { export const jsx: any; export const jsxs: any; export const Fragment: any; }
declare namespace JSX { interface IntrinsicElements { [name: string]: any } interface Element {} interface IntrinsicAttributes { key?: any } }
declare module "react-router-dom" { export const NavLink: any, Route: any, Routes: any, BrowserRouter: any; export function useLocation(): { pathname: string; search: string }; export function useNavigate(): (to: string) => void; export function useParams(): Record<string, string | undefined>; export function useSearchParams(): [URLSearchParams, (next: Record<string, string>) => void]; }
declare module "framer-motion" { export const AnimatePresence: any; export const motion: any; export const MotionConfig: any; export function useReducedMotion(): boolean | null; }
declare module "lucide-react" { export const Activity,ArrowLeft,ArrowRight,ArrowUpRight,Bell,BookOpen,BookOpenCheck,CalendarDays,ClipboardCheck,CheckCircle2,ChevronRight,Download,FileText,Filter,GraduationCap,LayoutDashboard,Library,Pencil,Plus,Power,RotateCcw,Save,Search,Settings2,Sparkles,Target,Timer,Trash2,Upload,X: any; }
declare module "*.css" {}
interface ImportMeta { env: { PROD: boolean; DEV: boolean; BASE_URL: string } }
