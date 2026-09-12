import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { blocksToHtml, newBlock, type BlockType, type EmailBlock } from "./blocks";
import { ImagePicker } from "./ImagePicker";

const PALETTE: { type: BlockType; fr: string; en: string; icon: string }[] = [
  { type: "heading", fr: "Titre", en: "Heading", icon: "H" },
  { type: "text", fr: "Texte", en: "Text", icon: "¶" },
  { type: "image", fr: "Image", en: "Image", icon: "▣" },
  { type: "button", fr: "Bouton", en: "Button", icon: "▭" },
  { type: "divider", fr: "Séparateur", en: "Divider", icon: "—" },
  { type: "spacer", fr: "Espace", en: "Spacer", icon: "↕" },
  { type: "social", fr: "Réseaux", en: "Social", icon: "@" },
];

const RICH: BlockType[] = ["heading", "text", "social"];

/** Inline rich-text zone: same editing commands as the classic editor, directly on the block. */
function InlineRich({
  block,
  onChange,
  onFocus,
  className,
}: {
  block: EmailBlock;
  onChange: (html: string) => void;
  onFocus: () => void;
  className: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== (block.text ?? "")) {
      ref.current.innerHTML = block.text ?? "";
    }
    // Only sync from the outside when switching blocks, never while typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [block.id]);

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      onFocus={onFocus}
      onInput={(e) => onChange((e.target as HTMLDivElement).innerHTML)}
      style={{ textAlign: block.align ?? "left" }}
      className={`outline-none focus:ring-2 focus:ring-primary/30 ${className}`}
    />
  );
}

export function VisualBuilder({
  blocks,
  onChange,
  preheader,
  locale,
}: {
  blocks: EmailBlock[];
  onChange: (blocks: EmailBlock[]) => void;
  preheader?: string;
  locale: "fr" | "en";
}) {
  const fr = locale === "fr";
  const [selected, setSelected] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");

  const update = (id: string, patch: Partial<EmailBlock>) =>
    onChange(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  const insertAt = (type: BlockType, index: number) => {
    const block = newBlock(type, locale);
    const next = [...blocks];
    next.splice(index, 0, block);
    onChange(next);
    setSelected(block.id);
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= blocks.length) return;
    const next = [...blocks];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    onChange(next);
  };

  const current = blocks.find((b) => b.id === selected) ?? null;
  const run = (cmd: string, value?: string) => {
    document.execCommand(cmd, false, value);
    const node = document.activeElement as HTMLDivElement | null;
    if (current && node && node.isContentEditable) update(current.id, { text: node.innerHTML });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr_260px]">
      {/* Left: block library, Brevo style */}
      <aside className="rounded-lg border border-border bg-surface p-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {fr ? "Blocs" : "Blocks"}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {PALETTE.map((item) => (
            <button
              key={item.type}
              type="button"
              draggable
              onDragStart={(e) => e.dataTransfer.setData("new-block", item.type)}
              onClick={() => insertAt(item.type, blocks.length)}
              className="flex cursor-grab flex-col items-center gap-1 rounded-md border border-border bg-card px-2 py-3 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary"
            >
              <span className="text-base text-foreground">{item.icon}</span>
              {fr ? item.fr : item.en}
            </button>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
          {fr
            ? "Glissez un bloc dans l'aperçu, puis cliquez sur le texte pour l'écrire directement."
            : "Drag a block onto the canvas, then click the text to write directly."}
        </p>
      </aside>

      {/* Center: responsive canvas */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface p-2">
          {[
            { cmd: "bold", label: "B", cls: "font-bold" },
            { cmd: "italic", label: "I", cls: "italic" },
            { cmd: "underline", label: "U", cls: "underline" },
            { cmd: "insertUnorderedList", label: "•", cls: "" },
            { cmd: "insertOrderedList", label: "1.", cls: "" },
            { cmd: "removeFormat", label: fr ? "Effacer" : "Clear", cls: "" },
          ].map((tool) => (
            <button
              key={tool.cmd}
              type="button"
              disabled={!current || !RICH.includes(current.type)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run(tool.cmd)}
              className={`h-8 min-w-8 rounded-md border border-border bg-card px-2 text-sm disabled:opacity-40 ${tool.cls}`}
            >
              {tool.label}
            </button>
          ))}
          <input
            type="color"
            aria-label={fr ? "Couleur du texte" : "Text color"}
            className="h-8 w-10 rounded-md border border-border bg-card"
            onChange={(e) => run("foreColor", e.target.value)}
          />
          <button
            type="button"
            disabled={!current || !RICH.includes(current.type)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const url = window.prompt(fr ? "Adresse du lien" : "Link URL", "https://");
              if (url) run("createLink", url);
            }}
            className="h-8 rounded-md border border-border bg-card px-2 text-sm disabled:opacity-40"
          >
            {fr ? "Lien" : "Link"}
          </button>
          <button
            type="button"
            disabled={!current || !RICH.includes(current.type)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run("insertHTML", "{{first_name}}")}
            className="h-8 rounded-md border border-border bg-card px-2 text-sm disabled:opacity-40"
          >
            {fr ? "Prénom" : "First name"}
          </button>
          <div className="ml-auto flex gap-1">
            <Button size="sm" variant={device === "desktop" ? "default" : "outline"} onClick={() => setDevice("desktop")}>
              {fr ? "Ordinateur" : "Desktop"}
            </Button>
            <Button size="sm" variant={device === "mobile" ? "default" : "outline"} onClick={() => setDevice("mobile")}>
              {fr ? "Mobile" : "Mobile"}
            </Button>
          </div>
        </div>

        <div
          className="min-h-[360px] rounded-lg border border-dashed border-border bg-surface p-4"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const type = e.dataTransfer.getData("new-block") as BlockType;
            if (type) insertAt(type, blocks.length);
          }}
        >
          {blocks.length === 0 && (
            <p className="py-16 text-center text-sm text-muted-foreground">
              {fr ? "Glissez un bloc ici pour composer votre email." : "Drag a block here to compose your email."}
            </p>
          )}
          <div
            className="mx-auto space-y-1 rounded-lg bg-card p-4 shadow-sm transition-[max-width]"
            style={{ maxWidth: device === "mobile" ? 380 : 600 }}
          >
            {blocks.map((block, index) => (
              <div
                key={block.id}
                draggable={selected !== block.id}
                onDragStart={() => setDragId(block.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const type = e.dataTransfer.getData("new-block") as BlockType;
                  if (type) {
                    e.stopPropagation();
                    insertAt(type, index);
                    return;
                  }
                  if (!dragId) return;
                  const from = blocks.findIndex((b) => b.id === dragId);
                  if (from >= 0) move(from, index);
                  setDragId(null);
                }}
                onClick={() => setSelected(block.id)}
                className={`group relative rounded-md border p-2 transition-colors ${
                  selected === block.id ? "border-primary bg-accent/30" : "border-transparent hover:border-border"
                }`}
              >
                {block.type === "heading" && (
                  <InlineRich
                    block={block}
                    onFocus={() => setSelected(block.id)}
                    onChange={(html) => update(block.id, { text: html })}
                    className="text-[22px] font-bold leading-snug text-foreground"
                  />
                )}
                {block.type === "text" && (
                  <InlineRich
                    block={block}
                    onFocus={() => setSelected(block.id)}
                    onChange={(html) => update(block.id, { text: html })}
                    className="text-sm leading-relaxed text-muted-foreground [&_a]:text-primary [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
                  />
                )}
                {block.type === "social" && (
                  <InlineRich
                    block={block}
                    onFocus={() => setSelected(block.id)}
                    onChange={(html) => update(block.id, { text: html })}
                    className="text-xs text-muted-foreground"
                  />
                )}
                {block.type === "image" && (
                  <div style={{ textAlign: block.align ?? "center" }}>
                    <img src={block.src ?? ""} alt="" className="inline-block max-w-full rounded-lg" />
                  </div>
                )}
                {block.type === "button" && (
                  <div style={{ textAlign: block.align ?? "center" }}>
                    <span
                      className="inline-block rounded-lg px-5 py-2.5 text-sm font-semibold text-primary-foreground"
                      style={{ background: block.color ?? "#1D4ED8" }}
                    >
                      {block.text ?? ""}
                    </span>
                  </div>
                )}
                {block.type === "divider" && <hr className="border-border" />}
                {block.type === "spacer" && <div className="h-7" />}

                <div className="absolute right-1 top-1 hidden gap-1 group-hover:flex">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      move(index, index - 1);
                    }}
                    className="rounded border border-border bg-card px-1 text-xs"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      move(index, index + 1);
                    }}
                    className="rounded border border-border bg-card px-1 text-xs"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onChange(blocks.filter((b) => b.id !== block.id));
                    }}
                    className="rounded border border-border bg-card px-1 text-xs text-destructive"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right: block settings */}
      <aside className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {fr ? "Réglages du bloc" : "Block settings"}
        </p>
        {!current && (
          <p className="text-sm text-muted-foreground">
            {fr ? "Sélectionnez un bloc pour le modifier." : "Select a block to edit it."}
          </p>
        )}
        {current && (
          <div className="space-y-2">
            {current.type === "image" && (
              <>
                <Input
                  placeholder="https://…"
                  value={current.src ?? ""}
                  onChange={(e) => update(current.id, { src: e.target.value })}
                />
                <ImagePicker
                  locale={locale}
                  label={fr ? "Charger / choisir une image" : "Upload / pick an image"}
                  onSelect={(url) => update(current.id, { src: url })}
                />
              </>
            )}
            {current.type === "button" && (
              <>
                <Input value={current.text ?? ""} onChange={(e) => update(current.id, { text: e.target.value })} />
                <Input
                  placeholder="https://…"
                  value={current.url ?? ""}
                  onChange={(e) => update(current.id, { url: e.target.value })}
                />
                <Input
                  type="color"
                  value={current.color ?? "#1D4ED8"}
                  onChange={(e) => update(current.id, { color: e.target.value })}
                />
              </>
            )}
            {current.type !== "divider" && current.type !== "spacer" && (
              <div className="flex gap-1">
                {(["left", "center", "right"] as const).map((a) => (
                  <Button
                    key={a}
                    size="sm"
                    variant={current.align === a ? "default" : "outline"}
                    onClick={() => update(current.id, { align: a })}
                  >
                    {a === "left" ? "⯇" : a === "center" ? "≡" : "⯈"}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
        <details className="rounded-md border border-border p-2 text-xs">
          <summary className="cursor-pointer text-muted-foreground">{fr ? "Voir le HTML" : "View HTML"}</summary>
          <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all">
            {blocksToHtml(blocks, preheader)}
          </pre>
        </details>
      </aside>
    </div>
  );
}
