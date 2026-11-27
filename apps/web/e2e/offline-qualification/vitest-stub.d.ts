declare module "vitest" {
  export const describe: (name: string, fn: () => void) => void;
  export const it: { (name: string, fn: () => void | Promise<void>): void; each: (cases: any[]) => (name: string, fn: (...args: any[]) => void) => void };
  export const afterEach: (fn: () => void) => void;
  export const expect: any;
  export const vi: { stubGlobal(name: string, value: unknown): void; unstubAllGlobals(): void };
}
