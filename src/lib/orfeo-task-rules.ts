export type OrfeoTaskTarget = "structure" | "contact";

/** Resolve Orfeo content_type & object_id for a task, preferring structure by default. */
export function resolveOrfeoTaskTarget(
  ids: { person: string; structure: string },
  target?: OrfeoTaskTarget,
): { content_type: OrfeoTaskTarget; object_id: number } {
  const chosen: OrfeoTaskTarget = target ?? (ids.structure ? "structure" : "contact");
  const raw = chosen === "structure" ? ids.structure : ids.person;
  const objectId = Number(raw);
  if (!raw || !Number.isFinite(objectId)) {
    if (chosen === "structure") throw new Error("Ce contact n'est pas relié à une structure Orfeo");
    throw new Error("Ce contact n'est pas relié à une fiche contact Orfeo");
  }
  return { content_type: chosen, object_id: objectId };
}

export function normalizeOrfeoTaskTargetType(contentType: unknown): OrfeoTaskTarget | "other" {
  const v = String(contentType ?? "").toLowerCase();
  if (v === "structure") return "structure";
  if (v === "contact" || v === "person" || v === "entity") return "contact";
  return "other";
}

function fold(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function matchesOrfeoTaskSearch(
  task: { title: string; entityName?: string | null; assigned?: string | null; by?: string | null },
  query: string,
): boolean {
  const words = fold(query).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fold([task.title, task.entityName ?? "", task.assigned ?? "", task.by ?? ""].join(" "));
  return words.every((w) => hay.includes(w));
}