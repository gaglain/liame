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

/**
 * Resolve the content_type to send when PATCHing an Orfeo task/note.
 * Orfeo resets content_type to "entity" if omitted on PATCH, hiding the task from structure views.
 */
export function resolveOrfeoPatchContentType(
  rawContentType: unknown,
  resolvedKind: OrfeoTaskTarget | null,
): string {
  const raw = String(rawContentType ?? "").trim();
  const lower = raw.toLowerCase();
  if (lower === "structure") return "structure";
  if (lower === "contact") return "contact";
  if (!raw || lower === "entity" || lower === "person") {
    return resolvedKind ?? (raw || "entity");
  }
  return raw;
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

export type OrfeoUserRef = { pk: string; name: string; email?: string | null };

/**
 * Match the signed-in Liame user (name + known emails) to their Orfeo account.
 * Returns null if no unambiguous match is found so another colleague's tasks are never shown as "mine".
 */
export function matchOrfeoUser(
  profile: { fullName?: string | null; emails: string[] },
  users: OrfeoUserRef[],
): OrfeoUserRef | null {
  const emails = new Set(profile.emails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  const byEmail = users.filter((u) => u.email && emails.has(u.email.trim().toLowerCase()));
  if (byEmail.length === 1) return byEmail[0] ?? null;

  const full = fold(profile.fullName ?? "").trim();
  if (full) {
    const exact = users.filter((u) => fold(u.name).trim() === full);
    if (exact.length === 1) return exact[0] ?? null;
  }

  // Match by first name (e.g. "Laurent Guillet" -> "Laurent") or email local part ("laurent@...").
  const tokens = new Set<string>();
  if (full) {
    const first = full.split(/\s+/)[0];
    if (first && first.length >= 3) tokens.add(first);
  }
  for (const e of emails) {
    const local = fold(e.split("@")[0] ?? "").split(/[._+-]/)[0];
    if (local && local.length >= 3) tokens.add(local);
  }
  if (tokens.size) {
    const byToken = users.filter((u) => {
      const uName = fold(u.name).trim();
      const uFirst = uName.split(/\s+/)[0] ?? "";
      return tokens.has(uName) || (uFirst.length >= 3 && tokens.has(uFirst));
    });
    if (byToken.length === 1) return byToken[0] ?? null;
  }
  return null;
}