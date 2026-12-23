import { z } from "zod";

export const FORM_FILE_MAX = 50 * 1024 * 1024;
export const formFileSchema = z.object({ path: z.string().max(1000), name: z.string().min(1).max(200), size: z.number().int().positive().max(FORM_FILE_MAX) });
export type FormFile = z.infer<typeof formFileSchema>;
export function parseFormFiles(raw: string): FormFile[] {
  if (!raw) return [];
  try { return z.array(formFileSchema).parse(JSON.parse(raw)); } catch { throw new Error("Fichiers invalides"); }
}
export function formFilePrefix(owner: string, form: string, key: string) { return `${owner}/${form}/${key}/`; }
export function validFormFilePath(path: string, owner: string, form: string, key: string) {
  const prefix = formFilePrefix(owner, form, key);
  return path.startsWith(prefix) && /^[a-f0-9-]{36}\/[a-zA-Z0-9_.-]+$/.test(path.slice(prefix.length)) && !path.includes("..");
}
export function formFileNames(raw: string) { return parseFormFiles(raw).map((f) => f.name).join(", "); }