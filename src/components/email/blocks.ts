export type BlockType = "heading" | "text" | "image" | "button" | "divider" | "spacer" | "social" | "video" | "logo" | "html" | "product" | "navigation" | "dynamic" | "section" | "settings";
export type EmailBlock = {
  id: string; type: BlockType; text?: string; url?: string; src?: string;
  align?: "left" | "center" | "right"; color?: string; background?: string | undefined;
  textColor?: string; fontFamily?: string; fontSize?: number; lineHeight?: number;
  padding?: number; radius?: number; width?: number; height?: number; alt?: string;
  price?: string; links?: { label: string; url: string }[] | undefined;
  columns?: number; children?: EmailBlock[][] | undefined;
};
export function newBlock(type: BlockType, locale: "fr" | "en"): EmailBlock {
  const fr = locale === "fr";
  const base: EmailBlock = { id: crypto.randomUUID(), type, align: "left" };
  switch (type) {
    case "heading": return { ...base, text: fr ? "Votre titre" : "Your headline", fontSize: 26 };
    case "text": return { ...base, text: fr ? "Écrivez votre message…" : "Write your message…" };
    case "dynamic": return { ...base, text: fr ? "Bonjour {{first_name}}," : "Hello {{first_name}}," };
    case "image": case "logo": return { ...base, src: "", alt: type === "logo" ? "Logo" : "", width: type === "logo" ? 200 : 560, align: "center" };
    case "video": return { ...base, src: "", url: "", text: fr ? "Voir la vidéo" : "Watch video", align: "center" };
    case "button": return { ...base, text: fr ? "Découvrir" : "Learn more", url: "https://", align: "center" };
    case "social": return { ...base, align: "center", links: [{ label: "LinkedIn", url: "https://linkedin.com" }, { label: "Instagram", url: "https://instagram.com" }] };
    case "navigation": return { ...base, align: "center", links: [{ label: fr ? "Accueil" : "Home", url: "https://" }, { label: "Contact", url: "https://" }] };
    case "html": return { ...base, text: "<p>Votre contenu HTML</p>" };
    case "product": return { ...base, text: fr ? "Nom du produit" : "Product name", price: "", src: "", url: "https://", align: "center" };
    case "section": return { ...base, columns: 2, children: [[newBlock("text", locale)], [newBlock("text", locale)]] };
    case "settings": return { ...base, width: 600, padding: 32 };
    case "spacer": return { ...base, height: 28 };
    default: return base;
  }
}
export function cloneBlock(block: EmailBlock): EmailBlock {
  return { ...block, id: crypto.randomUUID(), children: block.children?.map(col => col.map(cloneBlock)) };
}
export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function safeUrl(value?: string): string {
  if (!value) return "#";
  return /^(https?:\/\/|mailto:|tel:|\{\{)/i.test(value) ? escapeHtml(value) : "#";
}
function color(value: string | undefined, fallback: string): string {
  return value && /^#[a-f\d]{3,8}$/i.test(value) ? value : fallback;
}
function number(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : fallback;
}
const fonts = ["Arial", "Helvetica", "Verdana", "Georgia", "Tahoma", "Trebuchet MS"];
/** User-authored rich HTML is isolated in sandboxed previews; outgoing HTML is never executed by the app. */
export function blockToHtml(block: EmailBlock): string {
  const align = ["left", "center", "right"].includes(block.align ?? "") ? block.align : "left";
  const font = fonts.includes(block.fontFamily ?? "") ? block.fontFamily : "Arial";
  const style = `font-family:${font},sans-serif;font-size:${number(block.fontSize, block.type === "heading" ? 26 : 15)}px;line-height:${number(block.lineHeight, 1.7)};color:${color(block.textColor, "#0F172A")};text-align:${align}`;
  const img = block.src ? `<img src="${safeUrl(block.src)}" alt="${escapeHtml(block.alt ?? "")}" width="${number(block.width, 560)}" style="max-width:100%;height:auto;border-radius:${number(block.radius, 0)}px;display:inline-block" />` : "";
  const link = (text: string) => `<a href="${safeUrl(block.url)}" style="color:inherit">${text}</a>`;
  let body = "";
  switch (block.type) {
    case "settings": return "";
    case "heading": body = `<h1 style="${style};margin:0">${block.text ?? ""}</h1>`; break;
    case "text": case "dynamic": case "html": body = `<div style="${style}">${block.text ?? ""}</div>`; break;
    case "image": case "logo": body = block.url ? link(img) : img; break;
    case "video": body = link(`${img}<p style="${style}">▶ ${escapeHtml(block.text ?? "")}</p>`); break;
    case "product": body = `${link(img)}<h2 style="${style}">${escapeHtml(block.text ?? "")}</h2><p style="${style}">${escapeHtml(block.price ?? "")}</p>${link(escapeHtml(block.text ?? ""))}`; break;
    case "button": body = `<a href="${safeUrl(block.url)}" style="display:inline-block;padding:12px 24px;border-radius:${number(block.radius, 4)}px;background:${color(block.color, "#1D4ED8")};${style};color:${color(block.textColor, "#FFFFFF")};font-weight:600;text-decoration:none">${escapeHtml(block.text ?? "")}</a>`; break;
    case "divider": body = `<hr style="border:none;border-top:${number(block.height, 1)}px solid ${color(block.color, "#E2E8F0")};margin:12px 0" />`; break;
    case "spacer": body = `<div style="height:${number(block.height, 28)}px"></div>`; break;
    case "social": case "navigation": body = `<div style="${style}">${block.links ? block.links.map(item => `<a href="${safeUrl(item.url)}" style="color:inherit;display:inline-block;margin:4px 10px">${escapeHtml(item.label)}</a>`).join("") : escapeHtml(block.text ?? "")}</div>`; break;
    case "section": body = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${(block.children ?? []).map(col => `<td class="email-column" width="${100 / (block.children?.length || 1)}%" valign="top">${col.map(blockToHtml).join("")}</td>`).join("")}</tr></table>`; break;
  }
  return `<div style="text-align:${align};padding:${number(block.padding, 8)}px;background:${color(block.background, "transparent")};border-radius:${number(block.radius, 0)}px">${body}</div>`;
}
export function blocksToHtml(blocks: EmailBlock[], preheader?: string): string {
  const settings = blocks.find(b => b.type === "settings");
  const width = number(settings?.width, 600);
  const bg = color(settings?.background, "#F1F5F9");
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>@media(max-width:600px){.email-column{display:block!important;width:100%!important}.email-container{width:100%!important}}</style></head><body style="margin:0;padding:0;background:${bg}">${preheader ? `<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader)}</div>` : ""}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${bg};padding:24px 0"><tr><td align="center"><table class="email-container" role="presentation" width="${width}" cellpadding="0" cellspacing="0" style="width:${width}px;max-width:100%;background:${color(settings?.color, "#FFFFFF")}"><tr><td style="padding:${number(settings?.padding, 32)}px">${blocks.map(blockToHtml).join("")}<p style="font:12px Arial,sans-serif;text-align:center">{{unsubscribe}}</p></td></tr></table></td></tr></table></body></html>`;
}
export function blocksToText(blocks: EmailBlock[]): string {
  return blocks.map(b => {
    if (b.type === "section") return (b.children ?? []).map(blocksToText).join("\n\n");
    if (["settings", "divider", "spacer"].includes(b.type)) return "";
    if (b.links) return b.links.map(l => `${l.label}: ${l.url}`).join(" · ");
    return [b.text?.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""), b.price, b.url, b.src].filter(Boolean).join("\n");
  }).filter(Boolean).join("\n\n");
}
