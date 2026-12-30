export const ALL_MEDIA = "all";
export const UNFILED_MEDIA = "none";

/** Keep folder filtering identical in the library and the email image picker. */
export function filterMediaByFolder<T extends { folder_id: string | null }>(items: T[], folderId: string): T[] {
  if (folderId === ALL_MEDIA) return items;
  if (folderId === UNFILED_MEDIA) return items.filter((item) => item.folder_id === null);
  return items.filter((item) => item.folder_id === folderId);
}
