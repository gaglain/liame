export type BlockType = "heading" | "text" | "image" | "button" | "divider" | "spacer" | "social";

export type EmailBlock = {
  id: string;
  type: BlockType;
  text?: string;
  url?: string;
  src?: string;
  align?: "left" | "center" | "right";
  color?: string;
};

export function newBlock(type: BlockType, locale: "fr" | "en"): EmailBlock {
  const fr = locale === "fr";
  const id = `b${Date.now()}${Math.floor(Math.random() * 1000)}`;
  switch (type) {
    case "heading":
      return { id, type, text: fr ? "Votre titre accrocheur" : "Your catchy headline", align: "left" };
    case "text":
      return {
        id,
        type,
        text: fr
          ? "Écrivez ici votre message. Parlez de votre offre, de vos nouveautés ou de votre invitation."
          : "Write your message here. Introduce your offer, your news or your invitation.",
        align: "left",
      };
    case "image":
      return { id, type, src: "https://placehold.co/1200x600/1D4ED8/FFFFFF/png?text=Image", align: "center" };
    case "button":
      return { id, type, text: fr ? "Découvrir" : "Learn more", url: "https://", align: "center", color: "#1D4ED8" };
    case "social":
      return { id, type, text: "LinkedIn · Instagram · X", align: "center" };
    case "spacer":
      return { id, type };
    default:
      return { id, type: "divider" };
  }
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br />");
}

/** Rich text blocks store inline HTML written in the editor, so they are not escaped. */
export function blockToHtml(block: EmailBlock): string {
  const align = block.align ?? "left";
  switch (block.type) {
    case "heading":
      return `<h1 style="margin:0 0 16px;font-family:Helvetica,Arial,sans-serif;font-size:26px;line-height:1.3;color:#0F172A;text-align:${align}">${block.text ?? ""}</h1>`;
    case "text":
      return `<div style="margin:0 0 16px;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.7;color:#334155;text-align:${align}">${block.text ?? ""}</div>`;
    case "image":
      return `<div style="text-align:${align};margin:0 0 16px"><img src="${block.src ?? ""}" alt="" width="560" style="max-width:100%;border-radius:8px;display:inline-block" /></div>`;
    case "button":
      return `<div style="text-align:${align};margin:8px 0 20px"><a href="${block.url ?? "#"}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:${block.color ?? "#1D4ED8"};color:#FFFFFF;font-family:Helvetica,Arial,sans-serif;font-size:15px;font-weight:600;text-decoration:none">${escapeHtml(block.text ?? "")}</a></div>`;
    case "divider":
      return `<hr style="border:none;border-top:1px solid #E2E8F0;margin:20px 0" />`;
    case "spacer":
      return `<div style="height:28px"></div>`;
    case "social":
      return `<p style="margin:0 0 16px;font-family:Helvetica,Arial,sans-serif;font-size:13px;color:#64748B;text-align:${align}">${escapeHtml(block.text ?? "")}</p>`;
  }
}

export function blocksToHtml(blocks: EmailBlock[], preheader?: string): string {
  const hidden = preheader
    ? `<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader)}</div>`
    : "";
  return `<!doctype html><html><body style="margin:0;padding:0;background:#F1F5F9">${hidden}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F5F9;padding:24px 0"><tr><td align="center"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:#FFFFFF;border-radius:12px;padding:32px">${blocks
    .map(blockToHtml)
    .join("")}<p style="margin:24px 0 0;font-family:Helvetica,Arial,sans-serif;font-size:12px;color:#94A3B8;text-align:center">{{unsubscribe}}</p></table></td></tr></table></body></html>`;
}

export function blocksToText(blocks: EmailBlock[]): string {
  return blocks
    .map((b) => {
      if (b.type === "button") return `${b.text ?? ""} : ${b.url ?? ""}`;
      if (b.type === "image") return b.src ?? "";
      if (b.type === "divider" || b.type === "spacer") return "";
      return (b.text ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "");
    })
    .filter(Boolean)
    .join("\n\n");
}
