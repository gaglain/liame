import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { blocksToHtml, newBlock, type BlockType, type EmailBlock } from "./blocks";

const PALETTE: { type: BlockType; fr: string; en: string }[] = [
  { type: "heading", fr: "Titre", en: "Heading" },
  { type: "text", fr: "Texte", en: "Text" },
  { type: "image", fr: "Image", en: "Image" },
  { type: "button", fr: "Bouton", en: "Button" },
  { type: "divider", fr: "Séparateur", en: "Divider" },
  { type: "spacer", fr: "Espace", en: "Spacer" },
  { type: "social", fr: "Réseaux", en: "Social" },
];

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

  const update = (id: string, patch: Partial<EmailBlock>) =>
    onChange(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  const move = (from: number, to: number) => {
    if (to < 0 || to >= blocks.length) return;
    const next = [...blocks];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    onChange(next);
  };

  const current = blocks.find((b) => b.id === selected) ?? null;

  return (
    <div className="grid gap-4 lg:grid-cols-[160px_1fr_240px]">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {fr ? "Blocs" : "Blocks"}
        </p>
        {PALETTE.map((item) => (
          <button
            key={item.type}
            draggable
            onDragStart={(e) => e.dataTransfer.setData("new-block", item.type)}
            onClick={() => {
              const block = newBlock(item.type, locale);
              onChange([...blocks, block]);
              setSelected(block.id);
            }}
            className="w-full cursor-grab rounded-md border border-border bg-card px-3 py-2 text-left text-sm hover:border-primary hover:text-primary"
          >
            {fr ? item.fr : item.en}
          </button>
        ))}
      </div>

      <div
        className="min-h-[320px] rounded-lg border border-dashed border-border bg-surface p-4"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const type = e.dataTransfer.getData("new-block") as BlockType;
          if (type) {
            const block = newBlock(type, locale);
            onChange([...blocks, block]);
            setSelected(block.id);
          }
        }}
      >
        {blocks.length === 0 && (
          <p className="py-16 text-center text-sm text-muted-foreground">
            {fr ? "Glissez un bloc ici pour composer votre email." : "Drag a block here to compose your email."}
          </p>
        )}
        <div className="mx-auto max-w-[600px] space-y-2 rounded-lg bg-card p-4">
          {blocks.map((block, index) => (
            <div
              key={block.id}
              draggable
              onDragStart={() => setDragId(block.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (!dragId) return;
                const from = blocks.findIndex((b) => b.id === dragId);
                if (from >= 0) move(from, index);
                setDragId(null);
              }}
              onClick={() => setSelected(block.id)}
              className={`group relative cursor-pointer rounded-md border p-2 transition-colors ${
                selected === block.id ? "border-primary bg-accent/40" : "border-transparent hover:border-border"
              }`}
            >
              <div dangerouslySetInnerHTML={{ __html: blockPreview(block) }} />
              <div className="absolute right-1 top-1 hidden gap-1 group-hover:flex">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    move(index, index - 1);
                  }}
                  className="rounded border border-border bg-card px-1 text-xs"
                >
                  ↑
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    move(index, index + 1);
                  }}
                  className="rounded border border-border bg-card px-1 text-xs"
                >
                  ↓
                </button>
                <button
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

      <div className="space-y-3">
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
            {(current.type === "heading" || current.type === "social") && (
              <Input value={current.text ?? ""} onChange={(e) => update(current.id, { text: e.target.value })} />
            )}
            {current.type === "text" && (
              <Textarea
                rows={6}
                value={current.text ?? ""}
                onChange={(e) => update(current.id, { text: e.target.value })}
              />
            )}
            {current.type === "image" && (
              <Input
                placeholder="https://…"
                value={current.src ?? ""}
                onChange={(e) => update(current.id, { src: e.target.value })}
              />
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
      </div>
    </div>
  );
}

function blockPreview(block: EmailBlock) {
  const align = block.align ?? "left";
  switch (block.type) {
    case "heading":
      return `<h2 style="font-size:22px;font-weight:700;text-align:${align};margin:0">${block.text ?? ""}</h2>`;
    case "text":
      return `<p style="font-size:14px;line-height:1.7;text-align:${align};margin:0;white-space:pre-wrap">${block.text ?? ""}</p>`;
    case "image":
      return `<div style="text-align:${align}"><img src="${block.src ?? ""}" style="max-width:100%;border-radius:8px" /></div>`;
    case "button":
      return `<div style="text-align:${align}"><span style="display:inline-block;padding:10px 20px;border-radius:8px;background:${block.color ?? "#1D4ED8"};color:#fff;font-size:14px;font-weight:600">${block.text ?? ""}</span></div>`;
    case "divider":
      return `<hr style="border:none;border-top:1px solid #E2E8F0" />`;
    case "spacer":
      return `<div style="height:28px"></div>`;
    default:
      return `<p style="font-size:12px;color:#64748B;text-align:${align};margin:0">${block.text ?? ""}</p>`;
  }
}
