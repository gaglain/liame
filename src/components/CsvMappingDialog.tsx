import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useI18n } from "@/lib/i18n";

export type MappedImport = {
  newFields: { key: string; label: string }[];
  rows: {
    email: string;
    first_name?: string;
    last_name?: string;
    phone?: string;
    tags?: string[];
    custom?: Record<string, string>;
  }[];
};

/** Parse CSV with quotes; delimiter auto-detected among ; , tab. */
function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = [";", ",", "\t"].map((d) => [d, firstLine.split(d).length] as const);
  const delim = counts.sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows;
}

const slug = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "champ";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function guess(header: string, sample: string, fields: { key: string }[]): string {
  const h = slug(header);
  if (/e?_?mail|courriel/.test(h) || EMAIL_RE.test(sample.trim())) return "email";
  if (/^(first_?name|prenom|firstname)$/.test(h)) return "first_name";
  if (/^(last_?name|nom|lastname|nom_de_famille)$/.test(h)) return "last_name";
  if (/phone|tel|mobile|portable/.test(h)) return "phone";
  if (/^(tags?|etiquettes?)$/.test(h)) return "tags";
  if (fields.some((f) => f.key === h)) return `field:${h}`;
  return "new";
}

export function CsvMappingDialog({
  text,
  fields,
  pending,
  onCancel,
  onConfirm,
}: {
  text: string;
  fields: { key: string; label: string }[];
  pending: boolean;
  onCancel: () => void;
  onConfirm: (m: MappedImport) => void;
}) {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const parsed = useMemo(() => parseCsv(text), [text]);
  const headerLooksLikeData = parsed[0]?.some((v) => EMAIL_RE.test(v.trim())) ?? false;
  const headers = headerLooksLikeData
    ? (parsed[0] ?? []).map((_, i) => `${fr ? "Colonne" : "Column"} ${i + 1}`)
    : (parsed[0] ?? []);
  const body = headerLooksLikeData ? parsed : parsed.slice(1);

  const [mapping, setMapping] = useState<string[]>(() => {
    let emailUsed = false;
    return headers.map((h, i) => {
      const g = guess(h, body[0]?.[i] ?? "", fields);
      if (g === "email") { if (emailUsed) return "new"; emailUsed = true; }
      return headerLooksLikeData && g === "new" ? "ignore" : g;
    });
  });
  const [newLabels, setNewLabels] = useState<string[]>(() => headers.map((h) => h));

  const emailCol = mapping.indexOf("email");

  const submit = () => {
    const newFields: MappedImport["newFields"] = [];
    const keyFor: (string | null)[] = mapping.map((m, i) => {
      if (m.startsWith("field:")) return m.slice(6);
      if (m === "new") {
        const label = (newLabels[i] ?? headers[i] ?? "").trim() || `champ_${i + 1}`;
        const key = slug(label);
        if (!newFields.some((f) => f.key === key)) newFields.push({ key, label });
        return key;
      }
      return null;
    });
    const rows = body.map((cells) => {
      const r: MappedImport["rows"][number] = { email: cells[emailCol] ?? "" };
      const custom: Record<string, string> = {};
      mapping.forEach((m, i) => {
        const v = (cells[i] ?? "").trim();
        if (!v) return;
        if (m === "first_name" || m === "last_name" || m === "phone") r[m] = v;
        else if (m === "tags") r.tags = v.split(/[|,;]/).map((t) => t.trim()).filter(Boolean);
        else if (keyFor[i]) custom[keyFor[i]!] = v;
      });
      if (Object.keys(custom).length) r.custom = custom;
      return r;
    });
    onConfirm({ newFields, rows });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{fr ? "Associer les colonnes du fichier" : "Map file columns"}</DialogTitle>
          <DialogDescription>
            {fr
              ? `${body.length} lignes détectées. Choisissez pour chaque colonne un champ existant, créez un nouveau champ ou ignorez-la.`
              : `${body.length} rows found. For each column pick an existing field, create a new one, or skip it.`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {headers.map((h, i) => (
            <div key={i} className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-[1fr_1fr]">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{h || `${fr ? "Colonne" : "Column"} ${i + 1}`}</p>
                <p className="truncate text-xs text-muted-foreground">{body.slice(0, 2).map((r) => r[i]).filter(Boolean).join(" · ") || "—"}</p>
              </div>
              <div className="space-y-2">
                <Select value={mapping[i] ?? "ignore"} onValueChange={(v) => setMapping((m) => m.map((x, j) => (j === i ? v : v === "email" && x === "email" ? "ignore" : x)))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="email">Email</SelectItem>
                    <SelectItem value="first_name">{fr ? "Prénom" : "First name"}</SelectItem>
                    <SelectItem value="last_name">{fr ? "Nom" : "Last name"}</SelectItem>
                    <SelectItem value="phone">{fr ? "Téléphone" : "Phone"}</SelectItem>
                    <SelectItem value="tags">Tags</SelectItem>
                    {fields.map((f) => (
                      <SelectItem key={f.key} value={`field:${f.key}`}>{f.label}</SelectItem>
                    ))}
                    <SelectItem value="new">{fr ? "+ Créer un nouveau champ" : "+ Create new field"}</SelectItem>
                    <SelectItem value="ignore">{fr ? "Ignorer" : "Skip"}</SelectItem>
                  </SelectContent>
                </Select>
                {mapping[i] === "new" && (
                  <Input
                    value={newLabels[i] ?? ""}
                    maxLength={80}
                    placeholder={fr ? "Nom du nouveau champ" : "New field name"}
                    onChange={(e) => setNewLabels((l) => l.map((x, j) => (j === i ? e.target.value : x)))}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
        {emailCol < 0 && (
          <p className="text-sm text-destructive">{fr ? "Associez une colonne au champ Email." : "Map one column to Email."}</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>{fr ? "Annuler" : "Cancel"}</Button>
          <Button disabled={emailCol < 0 || pending} onClick={submit}>
            {pending ? "…" : fr ? "Importer" : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
