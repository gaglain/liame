declare module "bun:test" {
  export const test: (name: string, fn: () => void | Promise<void>) => void;
  export const expect: (value: unknown) => { toBe: (v: unknown) => void; toEqual: (v: unknown) => void; [k: string]: (...a: never[]) => void };
}
