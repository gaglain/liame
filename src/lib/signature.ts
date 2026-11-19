/** Builds the final signature block: optional profile photo next to the formatted text. */
export function buildSignature(html: string, photo: string | null | undefined): string {
  const text = (html ?? "").trim();
  if (!text && !photo) return "";
  const img = photo ? `<td style="padding-right:12px;vertical-align:top"><img src="${photo.replace(/"/g, "&quot;")}" alt="" width="64" height="64" style="width:64px;height:64px;border-radius:50%;object-fit:cover"></td>` : "";
  return `<br><table data-signature="1" cellpadding="0" cellspacing="0" style="margin-top:16px;border-top:1px solid #e2e8f0;padding-top:12px"><tr>${img}<td style="vertical-align:top">${text}</td></tr></table>`;
}
