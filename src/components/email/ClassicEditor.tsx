import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { ImagePicker } from "./ImagePicker";
import { MediaPickerDialog } from "@/components/media/MediaPickerDialog";
import { shareMedia } from "@/lib/documents.functions";

const TOOLS = [
  { cmd: "bold", label: "B", className: "font-bold" },
  { cmd: "italic", label: "I", className: "italic" },
  { cmd: "underline", label: "U", className: "underline" },
  { cmd: "strikeThrough", label: "S", className: "line-through" },
  { cmd: "insertUnorderedList", label: "• —" },
  { cmd: "insertOrderedList", label: "1." },
  { cmd: "justifyLeft", label: "⯇" },
  { cmd: "justifyCenter", label: "≡" },
  { cmd: "justifyRight", label: "⯈" },
] as const;

export function ClassicEditor({
  html,
  onChange,
  locale,
  variables,
}: {
  html: string;
  onChange: (html: string) => void;
  locale: "fr" | "en";
  variables?: string[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const fr = locale === "fr";
  const [pdfOpen, setPdfOpen] = useState(false);
  const savedRange = useRef<Range | null>(null);
  const share = useServerFn(shareMedia);

  /** The library dialog takes focus, so remember where the cursor was. */
  const rememberCursor = () => {
    const selection = window.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    savedRange.current = range && ref.current?.contains(range.commonAncestorContainer) ? range.cloneRange() : null;
  };
  const restoreCursor = () => {
    const editor = ref.current;
    if (!editor) return;
    editor.focus();
    const selection = window.getSelection();
    if (!selection) return;
    let range = savedRange.current;
    if (!range) {
      range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
    }
    selection.removeAllRanges();
    selection.addRange(range);
  };
  const insertTrackedPdf = async (id: string) => {
    try {
      const { url, name } = await share({ data: { id } });
      // Wait for the dialog to hand focus back before writing into the editor.
      window.setTimeout(() => {
        restoreCursor();
        const selected = window.getSelection()?.toString().trim();
        const label = (selected || name).replace(/&/g, "&amp;").replace(/</g, "&lt;");
        document.execCommand("insertHTML", false, `<a href="${url}">${label}</a>&nbsp;`);
        if (ref.current) onChange(ref.current.innerHTML);
      }, 200);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Error");
    }
  };

  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== html) ref.current.innerHTML = html;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = (cmd: string, value?: string) => {
    ref.current?.focus();
    document.execCommand(cmd, false, value);
    if (ref.current) onChange(ref.current.innerHTML);
  };

  return (
    <div className="rounded-lg border border-border">
      <div className="flex flex-wrap items-center gap-1 border-b border-border bg-surface p-2">
        {TOOLS.map((tool) => (
          <button
            key={tool.cmd}
            type="button"
            onClick={() => run(tool.cmd)}
            className={`h-8 min-w-8 rounded-md border border-border bg-card px-2 text-sm ${"className" in tool ? (tool.className ?? "") : ""}`}
          >
            {tool.label}
          </button>
        ))}
        <select
          className="h-8 rounded-md border border-border bg-card px-2 text-sm"
          onChange={(e) => run("formatBlock", e.target.value)}
          defaultValue=""
        >
          <option value="">{fr ? "Style" : "Style"}</option>
          <option value="H1">Titre 1</option>
          <option value="H2">Titre 2</option>
          <option value="P">{fr ? "Paragraphe" : "Paragraph"}</option>
          <option value="BLOCKQUOTE">{fr ? "Citation" : "Quote"}</option>
        </select>
        <select className="h-8 rounded-md border border-border bg-card px-2 text-sm" defaultValue=""
          onChange={(e) => { if (e.target.value) run("fontName", e.target.value); }} aria-label={fr ? "Police" : "Font"}>
          <option value="">{fr ? "Police" : "Font"}</option>
          {["Helvetica", "Arial", "Georgia", "Times New Roman", "Verdana", "Courier New"].map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <select className="h-8 rounded-md border border-border bg-card px-2 text-sm" defaultValue=""
          onChange={(e) => { if (e.target.value) run("fontSize", e.target.value); }} aria-label={fr ? "Taille" : "Size"}>
          <option value="">{fr ? "Taille" : "Size"}</option>
          {[["1", "8pt"], ["2", "10pt"], ["3", "12pt"], ["4", "14pt"], ["5", "18pt"], ["6", "24pt"], ["7", "36pt"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input
          type="color"
          className="h-8 w-10 rounded-md border border-border bg-card"
          onChange={(e) => run("hiliteColor", e.target.value)}
          defaultValue="#ffff00"
          aria-label={fr ? "Surlignage" : "Highlight"}
          title={fr ? "Surlignage" : "Highlight"}
        />
        <input
          type="color"
          className="h-8 w-10 rounded-md border border-border bg-card"
          onChange={(e) => run("foreColor", e.target.value)}
          aria-label={fr ? "Couleur du texte" : "Text color"}
        />
        <button
          type="button"
          onClick={() => {
            const url = window.prompt(fr ? "Adresse du lien" : "Link URL", "https://");
            if (url) run("createLink", url);
          }}
          className="h-8 rounded-md border border-border bg-card px-2 text-sm"
        >
          {fr ? "Lien" : "Link"}
        </button>
        <ImagePicker
          locale={locale}
          label={fr ? "Image" : "Image"}
          onSelect={(url) => run("insertImage", url)}
        />
        <button
          type="button"
          title={fr ? "Insère un lien vers un PDF de la bibliothèque et suit sa lecture page par page" : "Inserts a link to a library PDF and tracks its reading page by page"}
          onMouseDown={rememberCursor}
          onClick={() => setPdfOpen(true)}
          className="h-8 rounded-md border border-border bg-card px-2 text-sm"
        >
          {fr ? "PDF suivi" : "Tracked PDF"}
        </button>
        <MediaPickerDialog
          open={pdfOpen}
          onOpenChange={setPdfOpen}
          locale={locale}
          only="pdf"
          onPick={(files) => {
            const file = files[0];
            if (file) void insertTrackedPdf(file.id);
          }}
        />
        <button
          type="button"
          onClick={() => {
            const url = window.prompt(fr ? "Lien du bouton" : "Button link", "https://");
            if (!url) return;
            const label = window.prompt(fr ? "Texte du bouton" : "Button label", fr ? "Découvrir" : "Learn more") || "OK";
            run("insertHTML", `<p><a href="${url.replace(/"/g, "&quot;")}" style="display:inline-block;background:#1D4ED8;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">${label.replace(/</g, "&lt;")}</a></p>`);
          }}
          className="h-8 rounded-md border border-border bg-card px-2 text-sm"
        >
          {fr ? "Bouton" : "Button"}
        </button>
        <button type="button" onClick={() => run("insertHorizontalRule")} className="h-8 rounded-md border border-border bg-card px-2 text-sm">―</button>
        {variables ? (
          <select
            className="h-8 rounded-md border border-border bg-card px-2 text-sm"
            value=""
            onChange={(e) => { if (e.target.value) run("insertText", `{{${e.target.value}}}`); }}
          >
            <option value="">{fr ? "+ Champ personnalisé" : "+ Custom field"}</option>
            {variables.map((v) => <option key={v} value={v}>{`{{${v}}}`}</option>)}
          </select>
        ) : (
          <button
            type="button"
            onClick={() => run("insertHTML", "{{first_name}}")}
            className="h-8 rounded-md border border-border bg-card px-2 text-sm"
          >
            {fr ? "Prénom" : "First name"}
          </button>
        )}
        <button type="button" onClick={() => run("removeFormat")} className="h-8 rounded-md border border-border bg-card px-2 text-sm">
          {fr ? "Effacer style" : "Clear"}
        </button>
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onInput={(e) => onChange((e.target as HTMLDivElement).innerHTML)}
        className="min-h-[260px] max-w-none px-4 py-3 text-sm leading-relaxed outline-none [&_h1]:mb-2 [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_a]:text-primary [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
      />
    </div>
  );
}
