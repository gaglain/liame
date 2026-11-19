export const ORFEO_NOTE_EDIT_ERROR = "Orfeo refuse actuellement la modification des notes depuis Liame. Modifiez cette note directement dans Orfeo.";

export function orfeoNotePath(noteId: string) {
  if (!/^\d+$/.test(noteId)) throw new Error("Identifiant de note invalide");
  return `/api/note/${noteId}/`;
}