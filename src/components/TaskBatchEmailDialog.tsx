import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { ClassicEditor } from "@/components/email/ClassicEditor";
import { Attachments, type Attachment } from "@/components/email/Attachments";
import { useMySignature } from "@/components/email/SignatureCard";
import { buildSignature } from "@/lib/signature";
import { getMailboxes } from "@/lib/mailboxes.functions";
import { listQuickTemplates } from "@/lib/quick-templates.functions";
import { sendBatchTaskEmails } from "@/lib/mail.functions";
import { resolveBatchRecipients, type TaskReference, type UnifiedTask } from "@/lib/task-groups";

export function TaskBatchEmailDialog({
  fr,
  open,
  onOpenChange,
  tasks,
  onSent,
}: {
  fr: boolean;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tasks: UnifiedTask[];
  onSent: (completedTaskRefs: TaskReference[]) => void;
}) {
  const qc = useQueryClient();
  const fetchMailboxes = useServerFn(getMailboxes);
  const fetchTemplates = useServerFn(listQuickTemplates);
  const sendBatch = useServerFn(sendBatchTaskEmails);

  const { data: mailboxData } = useQuery({ queryKey: ["mailboxes"], queryFn: () => fetchMailboxes(), enabled: open });
  const mailboxes = mailboxData?.mailboxes ?? [];
  const { data: tplData } = useQuery({ queryKey: ["quick-templates"], queryFn: () => fetchTemplates(), enabled: open });
  const sigQ = useMySignature();
  const sig = sigQ.data ? buildSignature(sigQ.data.html, sigQ.data.photo) : "";

  const [mailboxId, setMailboxId] = useState("");
  const [tplId, setTplId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [markDone, setMarkDone] = useState(true);
  const [editorKey, setEditorKey] = useState(0);

  useEffect(() => {
    if (open && sig && !body.includes('data-signature="1"')) {
      setBody((b) => b + sig);
      setEditorKey((k) => k + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sig]);

  const { recipients, missingEmailTasks } = useMemo(() => resolveBatchRecipients(tasks), [tasks]);
  const taskByKey = useMemo(() => new Map(tasks.map((t) => [t.key, t])), [tasks]);

  const applyTemplate = (id: string) => {
    setTplId(id);
    const tpl = tplData?.templates.find((x) => x.id === id);
    if (!tpl) return;
    setSubject(tpl.subject);
    setBody(tpl.html_body + (tpl.html_body.includes('data-signature="1"') ? "" : sig));
    setFiles(tpl.attachments);
    setEditorKey((k) => k + 1);
  };

  const sendMutation = useMutation({
    mutationFn: () =>
      sendBatch({
        data: {
          recipients: recipients.map((r) => ({
            email: r.email,
            contactId: r.contactId,
            taskRefs: r.taskKeys
              .map((k) => taskByKey.get(k))
              .filter((t): t is UnifiedTask => Boolean(t))
              .map((t) => ({ source: t.source, id: t.id })),
          })),
          subject: subject.trim(),
          body,
          ...(mailboxId ? { mailboxId } : {}),
          attachments: files.map((f) => ({ name: f.name, path: f.path, ...(f.type ? { type: f.type } : {}) })),
          markTasksDone: markDone,
        },
      }),
    onSuccess: (res) => {
      if (res.failed.length === 0) {
        toast.success(
          fr
            ? `${res.sent} email${res.sent > 1 ? "s" : ""} séparé${res.sent > 1 ? "s" : ""} envoyé${res.sent > 1 ? "s" : ""}${res.tasksCompleted ? ` · ${res.tasksCompleted} tâche${res.tasksCompleted > 1 ? "s" : ""} terminée${res.tasksCompleted > 1 ? "s" : ""}` : ""}`
            : `${res.sent} separate email(s) sent`,
        );
      } else {
        toast.warning(
          fr
            ? `${res.sent} envoyé(s), ${res.failed.length} échec(s) (${res.failed[0]?.email ?? ""})`
            : `${res.sent} sent, ${res.failed.length} failed`,
        );
      }
      qc.invalidateQueries({ queryKey: ["mail"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["orfeo-tasks"] });
      setSubject("");
      setBody(sig);
      setFiles([]);
      setTplId("");
      setEditorKey((k) => k + 1);
      onSent(res.completedTaskRefs);
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erreur d'envoi"),
  });

  const plain = body.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {fr
              ? `Envoyer en lot (${recipients.length} email${recipients.length > 1 ? "s" : ""} séparé${recipients.length > 1 ? "s" : ""})`
              : `Batch send (${recipients.length} separate emails)`}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="rounded-md border border-border bg-surface p-3 text-sm">
            <p className="font-medium">
              {fr
                ? "Chaque contact reçoit son propre email individuel (sans voir les autres destinataires)."
                : "Each contact receives their own individual email."}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {recipients.map((r) => (
                <Badge key={r.email} variant="secondary" className="font-normal">
                  {r.label} ({r.email})
                </Badge>
              ))}
            </div>
            {missingEmailTasks.length > 0 && (
              <p className="mt-2 text-xs text-destructive">
                {fr
                  ? `${missingEmailTasks.length} tâche(s) ignorée(s) car aucun email de contact n'est associé : ${missingEmailTasks.map((t) => t.structureName || t.title).slice(0, 3).join(", ")}${missingEmailTasks.length > 3 ? "…" : ""}`
                  : `${missingEmailTasks.length} task(s) skipped (no linked email).`}
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="text-muted-foreground">{fr ? "Depuis" : "From"}</span>
              <select className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={mailboxId} onChange={(e) => setMailboxId(e.target.value)}>
                <option value="">{fr ? "Boîte par défaut" : "Default mailbox"}</option>
                {mailboxes.map((b) => (
                  <option key={b.id} value={b.id}>{b.label} — {b.from_email}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-muted-foreground">{fr ? "Modèle d'email" : "Email template"}</span>
              <select className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={tplId} onChange={(e) => applyTemplate(e.target.value)}>
                <option value="">{fr ? "Choisir un modèle (optionnel)" : "Pick a template (optional)"}</option>
                {(tplData?.templates ?? []).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
          </div>

          <Input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={fr ? "Objet (ex. Relance — {{structure}})" : "Subject"}
          />

          <ClassicEditor
            key={editorKey}
            html={body}
            onChange={setBody}
            locale={fr ? "fr" : "en"}
            variables={["{{first_name|Bonjour}}", "{{last_name}}", "{{structure}}"]}
          />

          <Attachments items={files} onChange={setFiles} locale={fr ? "fr" : "en"} />

          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={markDone} onCheckedChange={(v) => setMarkDone(Boolean(v))} />
            <span>{fr ? "Marquer les tâches traitées comme effectuées après l'envoi" : "Mark sent tasks as done"}</span>
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {fr ? "Annuler" : "Cancel"}
            </Button>
            <Button
              type="button"
              disabled={recipients.length === 0 || !subject.trim() || !plain || sendMutation.isPending}
              onClick={() => sendMutation.mutate()}
            >
              {sendMutation.isPending
                ? (fr ? "Envoi en cours…" : "Sending…")
                : (fr ? `Envoyer ${recipients.length} email${recipients.length > 1 ? "s" : ""}` : `Send ${recipients.length} email(s)`)}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}