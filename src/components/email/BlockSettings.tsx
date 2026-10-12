import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AlignLeft, AlignCenter, AlignRight, Plus, Trash2 } from "lucide-react";
import { ImagePicker } from "./ImagePicker";
import type { EmailBlock } from "./blocks";

export function BlockSettings({ block, update, locale }: { block: EmailBlock; update: (patch: Partial<EmailBlock>) => void; locale: "fr" | "en" }) {
  const fr = locale === "fr";
  const field = (label: string, value: string, key: "text" | "url" | "alt" | "price") => <label className="block space-y-1 text-xs" key={key}>{label}<Input value={value} onChange={e => update({ [key]: e.target.value })} /></label>;
  const numeric = (label: string, key: "fontSize" | "padding" | "radius" | "width" | "height" | "lineHeight", fallback: number, step = 1) => <label className="block space-y-1 text-xs" key={key}>{label}<Input type="number" min={0} step={step} value={block[key] ?? fallback} onChange={e => update({ [key]: Math.max(0, Number(e.target.value)) })} /></label>;
  const swatch = (label: string, key: "color" | "background" | "textColor", fallback: string) => <label className="flex items-center justify-between gap-2 text-xs" key={key}>{label}<Input aria-label={label} type="color" className="h-8 w-12 p-1" value={block[key] ?? fallback} onChange={e => update({ [key]: e.target.value })} /></label>;
  const image = ["image", "logo", "video", "product"].includes(block.type);
  const rich = ["text", "heading", "dynamic"].includes(block.type);
  return <div className="space-y-4">
    {image && <><label className="block space-y-1 text-xs">{fr ? "Adresse de l’image" : "Image URL"}<Input value={block.src ?? ""} onChange={e => update({ src: e.target.value })} /></label><ImagePicker locale={locale} onSelect={src => update({ src })} label={fr ? "Choisir une image" : "Choose image"} />{field(fr ? "Texte alternatif" : "Alternative text", block.alt ?? "", "alt")}{numeric(fr ? "Largeur de l’image" : "Image width", "width", block.type === "logo" ? 200 : 560)}</>}
    {["button", "product", "video"].includes(block.type) && field(fr ? "Libellé" : "Label", block.text ?? "", "text")}
    {["button", "product", "image", "logo", "video"].includes(block.type) && field(fr ? "Adresse du lien" : "Link URL", block.url ?? "", "url")}
    {block.type === "video" && <p className="text-xs text-muted-foreground">{fr ? "La vignette ouvre la vidéo dans le navigateur du destinataire." : "The thumbnail opens the video in the recipient’s browser."}</p>}
    {block.type === "product" && field(fr ? "Prix / information" : "Price / information", block.price ?? "", "price")}
    {block.type === "html" && <label className="block space-y-1 text-xs">HTML<Textarea rows={8} value={block.text ?? ""} onChange={e => update({ text: e.target.value })} className="font-mono" /></label>}
    {block.type === "dynamic" && <p className="break-words text-xs text-muted-foreground">{fr ? "Champs personnalisés et données Orfeo : " : "Custom fields and Orfeo data: "}{"{{orfeo.titre}}, {{orfeo.nom_du_champ}}"}</p>}
    {block.type === "section" && <label className="block space-y-1 text-xs">{fr ? "Colonnes" : "Columns"}<select className="h-9 w-full rounded-md border border-input bg-background px-2" value={block.children?.length ?? 2} onChange={e => { const count = Number(e.target.value); const children = Array.from({ length: count }, (_, index) => block.children?.[index] ?? []); if ((block.children?.length ?? 0) > count) children[count - 1]?.push(...(block.children ?? []).slice(count).flat()); update({ columns: count, children }); }}><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option></select></label>}
    {block.links && <div className="space-y-2"><p className="text-xs font-medium">{fr ? "Liens" : "Links"}</p>{block.links.map((link, index) => <div className="space-y-1 border-b border-border pb-2" key={index}><div className="flex gap-1"><Input aria-label={fr ? "Nom du lien" : "Link name"} value={link.label} onChange={e => update({ links: block.links?.map((l, i) => i === index ? { ...l, label: e.target.value } : l) })} /><Button size="icon" variant="ghost" aria-label={fr ? "Supprimer le lien" : "Delete link"} onClick={() => update({ links: block.links?.filter((_, i) => i !== index) })}><Trash2 /></Button></div><Input aria-label={fr ? "Adresse du lien" : "Link URL"} value={link.url} onChange={e => update({ links: block.links?.map((l, i) => i === index ? { ...l, url: e.target.value } : l) })} /></div>)}<Button size="sm" variant="outline" onClick={() => update({ links: [...(block.links ?? []), { label: "Lien", url: "https://" }] })}><Plus />{fr ? "Ajouter un lien" : "Add link"}</Button></div>}
    {rich && <><label className="block space-y-1 text-xs">{fr ? "Police" : "Font"}<select className="h-9 w-full rounded-md border border-input bg-background px-2" value={block.fontFamily ?? "Arial"} onChange={e => update({ fontFamily: e.target.value })}>{["Arial", "Helvetica", "Verdana", "Georgia", "Tahoma", "Trebuchet MS"].map(font => <option key={font}>{font}</option>)}</select></label>{numeric(fr ? "Taille du texte" : "Font size", "fontSize", block.type === "heading" ? 26 : 15)}{numeric(fr ? "Interligne" : "Line height", "lineHeight", 1.7, 0.1)}</>}
    {block.type !== "settings" && <div className="flex gap-1">{(["left", "center", "right"] as const).map((align, i) => { const Icon = [AlignLeft, AlignCenter, AlignRight][i] ?? AlignLeft; return <Button key={align} size="icon" variant={(block.align ?? "left") === align ? "default" : "outline"} aria-label={align} onClick={() => update({ align })}><Icon /></Button>; })}</div>}
    {block.type === "settings" && <>{numeric(fr ? "Largeur de l’email" : "Email width", "width", 600)}{swatch(fr ? "Fond de l’email" : "Email background", "color", "#ffffff")}</>}
    {block.type === "button" && swatch(fr ? "Couleur du bouton" : "Button color", "color", "#1d4ed8")}
    {block.type === "divider" && swatch(fr ? "Couleur du trait" : "Line color", "color", "#e2e8f0")}
    {swatch(fr ? "Arrière-plan" : "Background", "background", "#ffffff")}
    {!["settings", "divider", "spacer", "image", "logo", "section"].includes(block.type) && swatch(fr ? "Couleur du texte" : "Text color", "textColor", block.type === "button" ? "#ffffff" : "#0f172a")}
    {numeric(fr ? "Espacement intérieur" : "Padding", "padding", block.type === "settings" ? 32 : 8)}
    {!["settings", "spacer"].includes(block.type) && numeric(fr ? "Coins arrondis" : "Corner radius", "radius", 0)}
    {["spacer", "divider"].includes(block.type) && numeric(fr ? "Hauteur" : "Height", "height", block.type === "spacer" ? 28 : 1)}
  </div>;
}
