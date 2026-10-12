import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Type, AlignLeft, Image, Video, MousePointer2, Braces, Stamp, Share2, Code, Minus, ShoppingBag, Menu, Space, Columns2, Undo2, Redo2, Monitor, Smartphone, Eye, Maximize2, Minimize2, Copy, Trash2, ArrowUp, ArrowDown, BookmarkPlus, Bold, Italic, Underline, List, ListOrdered, Link, RemoveFormatting, Settings2, Plus } from "lucide-react";
import { blocksToHtml, blockToHtml, cloneBlock, newBlock, type BlockType, type EmailBlock } from "./blocks";
import { BlockSettings } from "./BlockSettings";

const PALETTE = [
  { type: "heading", fr: "Titre", en: "Heading", icon: Type }, { type: "text", fr: "Texte", en: "Text", icon: AlignLeft },
  { type: "image", fr: "Image", en: "Image", icon: Image }, { type: "video", fr: "Vidéo", en: "Video", icon: Video },
  { type: "button", fr: "Bouton", en: "Button", icon: MousePointer2 }, { type: "dynamic", fr: "Contenu dynamique", en: "Dynamic content", icon: Braces },
  { type: "logo", fr: "Logo", en: "Logo", icon: Stamp }, { type: "social", fr: "Réseaux sociaux", en: "Social networks", icon: Share2 },
  { type: "html", fr: "HTML", en: "HTML", icon: Code }, { type: "divider", fr: "Séparateur", en: "Divider", icon: Minus },
  { type: "product", fr: "Produit", en: "Product", icon: ShoppingBag }, { type: "navigation", fr: "Navigation", en: "Navigation", icon: Menu },
  { type: "spacer", fr: "Espace", en: "Spacer", icon: Space },
] satisfies { type: BlockType; fr: string; en: string; icon: typeof Type }[];
const richTypes = ["heading", "text", "dynamic"];
type SavedSection = { id: string; name: string; blocks: EmailBlock[] };
function findBlock(blocks: EmailBlock[], id: string | null): EmailBlock | undefined {
  for (const block of blocks) { if (block.id === id) return block; const child = findBlock(block.children?.flat() ?? [], id); if (child) return child; }
  return undefined;
}
function mapBlocks(blocks: EmailBlock[], id: string, action: (b: EmailBlock) => EmailBlock[]): EmailBlock[] {
  return blocks.flatMap(b => b.id === id ? action(b) : [{ ...b, children: b.children?.map(col => mapBlocks(col, id, action)) }]);
}
function RichBlock({ block, change, focus, editorRef }: { block: EmailBlock; change: (text: string) => void; focus: () => void; editorRef: React.RefObject<HTMLDivElement | null> }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current && ref.current.innerHTML !== block.text && document.activeElement !== ref.current) ref.current.innerHTML = block.text ?? ""; }, [block.text]);
  return <div ref={ref} role="textbox" aria-label={block.type === "heading" ? "Titre du bloc" : "Texte du bloc"} contentEditable suppressContentEditableWarning onFocus={() => { editorRef.current = ref.current; focus(); }} onInput={e => change(e.currentTarget.innerHTML)} className="min-h-8 outline-none [&_a]:text-primary [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5" style={{ fontFamily: block.fontFamily ?? "Arial", fontSize: block.fontSize ?? (block.type === "heading" ? 26 : 15), fontWeight: block.type === "heading" ? 700 : undefined, lineHeight: block.lineHeight ?? 1.7, textAlign: block.align ?? "left", color: block.textColor ?? "var(--foreground)" }} />;
}
export function VisualBuilder({ blocks, onChange, preheader, locale, savedSections = [], onSaveSection }: { blocks: EmailBlock[]; onChange: (blocks: EmailBlock[]) => void; preheader?: string; locale: "fr" | "en"; savedSections?: SavedSection[]; onSaveSection?: (name: string, blocks: EmailBlock[]) => void }) {
  const fr = locale === "fr";
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<"blocks" | "sections" | "saved">("blocks");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [preview, setPreview] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [sectionName, setSectionName] = useState("");
  const editorRef = useRef<HTMLDivElement | null>(null);
  const rangeRef = useRef<Range | null>(null);
  const history = useRef<{ past: EmailBlock[][]; future: EmailBlock[][] }>({ past: [], future: [] });
  const latest = useRef(blocks);
  useEffect(() => { if (latest.current !== blocks) { history.current = { past: [], future: [] }; latest.current = blocks; } }, [blocks]);
  useEffect(() => { const capture = () => { const selection = window.getSelection(); if (selection?.rangeCount && editorRef.current?.contains(selection.anchorNode)) rangeRef.current = selection.getRangeAt(0).cloneRange(); }; document.addEventListener("selectionchange", capture); return () => document.removeEventListener("selectionchange", capture); }, []);
  const commit = (next: EmailBlock[]) => { history.current.past.push(blocks); history.current.future = []; latest.current = next; onChange(next); };
  const undo = (redo = false) => { const source = redo ? history.current.future : history.current.past; const next = source.pop(); if (!next) return; (redo ? history.current.past : history.current.future).push(blocks); latest.current = next; onChange(next); };
  const update = (id: string, patch: Partial<EmailBlock>) => commit(mapBlocks(blocks, id, b => [{ ...b, ...patch }]));
  const current = findBlock(blocks, selected);
  const insert = (items: EmailBlock[], parent?: string, column = 0, before?: string) => {
    const append = (list: EmailBlock[]) => { const index = before ? list.findIndex(b => b.id === before) : list.length; const next = [...list]; next.splice(index < 0 ? next.length : index, 0, ...items); return next; };
    commit(parent ? mapBlocks(blocks, parent, b => [{ ...b, children: b.children?.map((col, i) => i === column ? append(col) : col) }]) : append(blocks));
    setSelected(items[0]?.id ?? null);
  };
  const move = (id: string, direction: number) => {
    const reorder = (list: EmailBlock[]): EmailBlock[] => { const index = list.findIndex(b => b.id === id); if (index >= 0) { const target = index + direction; if (target < 0 || target >= list.length) return list; const next = [...list]; const item = next[index]; const other = next[target]; if (!item || !other) return list; next[index] = other; next[target] = item; return next; } return list.map(b => ({ ...b, children: b.children?.map(reorder) })); };
    commit(reorder(blocks));
  };
  const run = (cmd: string, value?: string) => { const node = editorRef.current; if (!node || !current || !richTypes.includes(current.type)) return; node.focus(); const selection = window.getSelection(); if (rangeRef.current && selection && node.contains(rangeRef.current.commonAncestorContainer)) { selection.removeAllRanges(); selection.addRange(rangeRef.current); } document.execCommand(cmd, false, value); update(current.id, { text: node.innerHTML }); };
  const iconButton = (label: string, Icon: typeof Type, action: () => void, disabled = false) => <Button type="button" size="icon" variant="ghost" title={label} aria-label={label} disabled={disabled} onMouseDown={e => e.preventDefault()} onClick={action}><Icon /></Button>;
  const drop = (e: React.DragEvent, parent?: string, col = 0, before?: string) => {
    e.preventDefault(); e.stopPropagation();
    const movingId = e.dataTransfer.getData("email-moving");
    if (movingId) {
      const moving = findBlock(blocks, movingId);
      if (!moving || movingId === before || movingId === parent || (parent && findBlock(moving.children?.flat() ?? [], parent))) return;
      const stripped = mapBlocks(blocks, movingId, () => []);
      const append = (list: EmailBlock[]) => { const next = [...list]; const index = before ? next.findIndex(b => b.id === before) : next.length; next.splice(index < 0 ? next.length : index, 0, moving); return next; };
      commit(parent ? mapBlocks(stripped, parent, b => [{ ...b, children: b.children?.map((list, i) => i === col ? append(list) : list) }]) : append(stripped));
      setSelected(movingId); return;
    }
    const type = e.dataTransfer.getData("email-block");
    if (PALETTE.some(p => p.type === type)) insert([newBlock(type as BlockType, locale)], parent, col, before);
  };
  const render = (block: EmailBlock, parent?: string, col = 0): React.ReactNode => {
    const active = selected === block.id;
    return <div key={block.id} draggable={!active} onDragStart={e => { e.stopPropagation(); e.dataTransfer.setData("email-moving", block.id); }} onClick={e => { e.stopPropagation(); setSelected(block.id); }} onDragOver={e => e.preventDefault()} onDrop={e => drop(e, parent, col, block.id)} className={`group relative min-w-0 border ${active ? "border-primary" : "border-transparent hover:border-border"}`} style={{ padding: block.padding ?? 8, background: block.background, borderRadius: block.radius ?? 0 }}>
      <div className={`relative z-10 mb-2 flex w-fit justify-end border border-border bg-card shadow-sm ${active ? "flex" : "invisible group-hover:visible"}`} onClick={e => e.stopPropagation()}>
        {iconButton(fr ? "Monter" : "Move up", ArrowUp, () => move(block.id, -1))}{iconButton(fr ? "Descendre" : "Move down", ArrowDown, () => move(block.id, 1))}{iconButton(fr ? "Dupliquer" : "Duplicate", Copy, () => commit(mapBlocks(blocks, block.id, b => [b, cloneBlock(b)])))}{iconButton(fr ? "Supprimer" : "Delete", Trash2, () => { commit(mapBlocks(blocks, block.id, () => [])); setSelected(null); })}
      </div>
      {block.type === "section" ? <div className={`grid gap-2 ${device === "mobile" ? "grid-cols-1" : block.children?.length === 3 ? "grid-cols-3" : block.children?.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>{block.children?.map((column, i) => <div key={i} className="min-h-20 min-w-0 border border-dashed border-border" onDragOver={e => e.preventDefault()} onDrop={e => drop(e, block.id, i)}>{column.map(b => render(b, block.id, i))}<div className="flex justify-center"><Button size="icon" variant="ghost" aria-label={`${fr ? "Ajouter un texte dans la colonne" : "Add text to column"} ${i + 1}`} onClick={e => { e.stopPropagation(); insert([newBlock("text", locale)], block.id, i); }}><Plus /></Button></div></div>)}</div>
      : richTypes.includes(block.type) ? <RichBlock block={block} editorRef={editorRef} focus={() => setSelected(block.id)} change={text => update(block.id, { text })} />
      : ["image", "logo", "video", "product"].includes(block.type) && !block.src ? <div className="flex min-h-24 flex-col items-center justify-center gap-2 bg-surface text-muted-foreground"><Image /><span className="text-xs">{fr ? "Choisir une image" : "Choose image"}</span>{block.type === "product" && <span>{block.text}</span>}</div>
      : <iframe title={`${block.type} ${block.id}`} sandbox="" className="pointer-events-none w-full border-0" style={{ height: block.type === "spacer" ? (block.height ?? 28) : block.type === "divider" ? 28 : block.type === "image" || block.type === "video" ? 220 : block.type === "logo" ? 100 : block.type === "product" ? 300 : block.type === "html" ? 160 : 76 }} srcDoc={`<!doctype html><html><body style="margin:0">${blockToHtml({ ...block, padding: 0, background: undefined })}</body></html>`} />}
    </div>;
  };
  const settings = blocks.find(b => b.type === "settings");
  return <div className={fullscreen ? "fixed inset-0 z-50 overflow-auto bg-background p-4" : "min-w-0 border border-border"}>
    <div className="flex flex-wrap items-center gap-1 border-b border-border bg-surface p-2">
      {iconButton(fr ? "Annuler" : "Undo", Undo2, () => undo(), !history.current.past.length)}{iconButton(fr ? "Rétablir" : "Redo", Redo2, () => undo(true), !history.current.future.length)}
      <span className="mx-1 h-6 border-l border-border" />
      {[{cmd:"bold",icon:Bold,label:fr?"Gras":"Bold"},{cmd:"italic",icon:Italic,label:fr?"Italique":"Italic"},{cmd:"underline",icon:Underline,label:fr?"Souligné":"Underline"},{cmd:"insertUnorderedList",icon:List,label:fr?"Liste à puces":"Bullet list"},{cmd:"insertOrderedList",icon:ListOrdered,label:fr?"Liste numérotée":"Numbered list"},{cmd:"removeFormat",icon:RemoveFormatting,label:fr?"Effacer le style":"Clear formatting"}].map(tool => <span key={tool.cmd}>{iconButton(tool.label, tool.icon, () => run(tool.cmd), !current || !richTypes.includes(current.type))}</span>)}
      {iconButton(fr ? "Insérer un lien" : "Insert link", Link, () => { const url = window.prompt(fr ? "Adresse du lien" : "Link URL", "https://"); if (url && /^(https?:\/\/|mailto:|tel:)/i.test(url)) run("createLink", url); }, !current || !richTypes.includes(current.type))}
      <select aria-label={fr ? "Personnalisation" : "Personalization"} className="h-8 max-w-36 rounded-md border border-input bg-background px-2 text-xs" value="" onChange={e => run("insertText", e.target.value)} disabled={!current || !richTypes.includes(current.type)}><option value="">{fr ? "Personnalisation" : "Personalization"}</option>{["first_name", "last_name", "company", "orfeo.titre"].map(key => <option key={key} value={`{{${key}}}`}>{key}</option>)}</select>
      <div className="ml-auto flex items-center gap-1">{iconButton(fr ? "Ordinateur" : "Desktop", Monitor, () => setDevice("desktop"))}{iconButton("Mobile", Smartphone, () => setDevice("mobile"))}{iconButton(fr ? "Aperçu" : "Preview", Eye, () => setPreview(!preview))}{iconButton(fr ? "Réglages de l’email" : "Email settings", Settings2, () => { if (settings) setSelected(settings.id); else { const next = newBlock("settings", locale); commit([next, ...blocks]); setSelected(next.id); } })}{iconButton(fr ? "Plein écran" : "Fullscreen", fullscreen ? Minimize2 : Maximize2, () => setFullscreen(!fullscreen))}</div>
    </div>
    <div className="grid min-w-0 xl:grid-cols-[230px_minmax(0,1fr)_230px] lg:grid-cols-[200px_minmax(0,1fr)]">
      <aside className="border-b border-border p-3 lg:border-b-0 lg:border-r">
        <div className="mb-3 flex border-b border-border" role="tablist">{(["blocks", "sections", "saved"] as const).map(value => <Button key={value} role="tab" aria-selected={tab === value} variant="ghost" size="sm" className={`flex-1 px-1 ${tab === value ? "border-b-2 border-primary text-primary" : "text-muted-foreground"}`} onClick={() => setTab(value)}>{value === "blocks" ? (fr ? "Blocs" : "Blocks") : value === "sections" ? "Sections" : (fr ? "Enregistré" : "Saved")}</Button>)}</div>
        {tab === "blocks" && <div className="grid grid-cols-3 gap-2 lg:grid-cols-2">{PALETTE.map(item => <Button key={item.type} variant="outline" draggable onDragStart={e => e.dataTransfer.setData("email-block", item.type)} onClick={() => insert([newBlock(item.type, locale)])} className="h-24 min-w-0 flex-col gap-3 whitespace-normal px-1 text-center text-xs leading-tight [&_svg]:size-6"><item.icon className="text-primary" />{fr ? item.fr : item.en}</Button>)}</div>}
        {tab === "sections" && <div className="space-y-2">{[1,2,3].map(count => <Button key={count} variant="outline" className="h-16 w-full" onClick={() => { const b = newBlock("section", locale); b.columns = count; b.children = Array.from({length:count}, () => [newBlock("text", locale)]); insert([b]); }}><Columns2 />{count} {fr ? (count === 1 ? "colonne" : "colonnes") : (count === 1 ? "column" : "columns")}</Button>)}<Button variant="outline" className="h-16 w-full" onClick={() => { const section = newBlock("section", locale); section.children = [[newBlock("image", locale)], [newBlock("heading", locale), newBlock("text", locale), newBlock("button", locale)]]; insert([section]); }}><Image />{fr ? "Image + texte" : "Image + text"}</Button></div>}
        {tab === "saved" && <div className="space-y-2">{savedSections.length === 0 && <p className="text-xs text-muted-foreground">{fr ? "Aucune section enregistrée." : "No saved sections."}</p>}{savedSections.map(s => <Button key={s.id} variant="outline" className="h-auto w-full justify-start whitespace-normal py-3 text-left" onClick={() => insert(s.blocks.map(cloneBlock))}><BookmarkPlus />{s.name}</Button>)}</div>}
      </aside>
      <main className="min-w-0 bg-surface p-3 sm:p-6" onDragOver={e => e.preventDefault()} onDrop={e => drop(e)}>
        <div className="mb-3 text-center text-xs text-muted-foreground">{device === "mobile" ? "Mobile · 375 px" : (fr ? "Ordinateur" : "Desktop")}</div>
        {preview ? <iframe title={fr ? "Aperçu de l’email" : "Email preview"} sandbox="" srcDoc={blocksToHtml(blocks, preheader)} className="mx-auto h-[700px] max-w-full border-0 bg-card" style={{ width: device === "mobile" ? 375 : settings?.width ?? 600 }} /> : <div className="mx-auto min-h-[480px] max-w-full bg-card shadow-sm" style={{ width: device === "mobile" ? 375 : settings?.width ?? 600, padding: settings?.padding ?? 24, background: settings?.color } as CSSProperties}>{blocks.filter(b => b.type !== "settings").map(b => render(b))}{blocks.filter(b => b.type !== "settings").length === 0 && <div className="flex min-h-80 items-center justify-center border border-dashed border-border text-muted-foreground"><Plus className="size-8" /></div>}</div>}
      </main>
      <aside className="min-w-0 space-y-4 border-t border-border p-4 lg:col-span-2 xl:col-span-1 xl:border-l xl:border-t-0">
        <h3 className="text-sm font-semibold">{current?.type === "settings" ? (fr ? "Réglages de l’email" : "Email settings") : (fr ? "Réglages du bloc" : "Block settings")}</h3>
        {current ? <><BlockSettings block={current} locale={locale} update={patch => update(current.id, patch)} />{current.type !== "settings" && onSaveSection && <div className="space-y-2 border-t border-border pt-3"><Input aria-label={fr ? "Nom de la section" : "Section name"} placeholder={fr ? "Nom de la section" : "Section name"} value={sectionName} onChange={e => setSectionName(e.target.value)} /><Button size="sm" variant="outline" className="w-full" disabled={!sectionName.trim()} onClick={() => { onSaveSection(sectionName.trim(), [cloneBlock(current)]); setSectionName(""); }}><BookmarkPlus />{fr ? "Enregistrer la section" : "Save section"}</Button></div>}</> : <p className="text-xs text-muted-foreground">{fr ? "Aucun bloc sélectionné" : "No block selected"}</p>}
        <details className="border-t border-border pt-3 text-xs"><summary>{fr ? "Code HTML" : "HTML code"}</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all">{blocksToHtml(blocks, preheader)}</pre></details>
      </aside>
    </div>
  </div>;
}
