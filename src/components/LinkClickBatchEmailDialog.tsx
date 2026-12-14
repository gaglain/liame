import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ClassicEditor } from "@/components/email/ClassicEditor";
import { Attachments, type Attachment } from "@/components/email/Attachments";
import { useMySignature } from "@/components/email/SignatureCard";
import { buildSignature } from "@/lib/signature";
import { getMailboxes } from "@/lib/mailboxes.functions";
import { listQuickTemplates } from "@/lib/quick-templates.functions";
import { sendBatchTaskEmails } from "@/lib/mail.functions";
import type { LinkClickContact } from "@/lib/link-clicks";

export function LinkClickBatchEmailDialog({ fr, open, onOpenChange, contacts }: {
  fr: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contacts: LinkClickContact[];
}) {
  const qc = useQueryClient();
  const fetchMailboxes = useServerFn(getMailboxes);
  const fetchTemplates = useServerFn(listQuickTemplates);
  const sendBatch = useServerFn(sendBatchTaskEmails);
  const { data: mailboxData } = useQuery({ queryKey: ["mailboxes"], queryFn: () => fetchMailboxes(), enabled: open });
  const { data: templateData } = useQuery({ queryKey: ["quick-templates"], queryFn: () => fetchTemplates(), enabled: open });
  const signatureQuery = useMySignature();
  const signature = signatureQuery.data ? buildSignature(signatureQuery.data.html, signatureQuery.data.photo) : "";
  const [mailboxId, setMailboxId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [editorKey, setEditorKey] = useState(0);

  useEffect(() => {
    if (open && signature && !body.includes('data-signature="1"')) {
      setBody((current) => current + signature);
      setEditorKey((key) => key + 1);
    }
    // The signature is appended once when it becomes available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, signature]);

  const applyTemplate = (id: string) => {
    setTemplateId(id);
    const template = templateData?.templates.find((item) => item.id === id);
    if (!template) return;
    setSubject(template.subject);
    setBody(template.html_body + (template.html_body.includes('data-signature="1"') ? "" : signature));
    setFiles(template.attachments);
    setEditorKey((key) => key + 1);
  };

  const send = useMutation({
    mutationFn: () => sendBatch({ data: {
      recipients: contacts.map((contact) => ({ email: contact.email, contactId: contact.contactId, taskRefs: [] })),
      subject: subject.trim(), body,
      ...(mailboxId ? { mailboxId } : {}),
      attachments: files.map((file) => ({ name: file.name, path: file.path, ...(file.type ? { type: file.type } : {}) })),
      markTasksDone: false,
    } }),
    onSuccess: (result) => {
      if (result.failed.length === 0) toast.success(fr ? `${result.sent} relance(s) individuelle(s) envoyée(s)` : `${result.sent} individual follow-up(s) sent`);
      else toast.warning(fr ? `${result.sent} envoyée(s), ${result.failed.length} échec(s) : ${result.failed[0]?.error ?? ""}` : `${result.sent} sent, ${result.failed.length} failed`);
      qc.invalidateQueries({ queryKey: ["mail"] });
      qc.invalidateQueries({ queryKey: ["link-click-tracking"] });
      setSubject(""); setBody(signature); setFiles([]); setTemplateId(""); setEditorKey((key) => key + 1);
      onOpenChange(false);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : String(error)),
  });

  const plain = body.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{fr ? `Relancer ${contacts.length} contact(s)` : `Follow up with ${contacts.length} contact(s)`}</DialogTitle>
        <DialogDescription>{fr ? "Chaque contact recevra un email séparé et personnalisé, sans voir les autres destinataires." : "Each contact receives a separate personalized email and cannot see the other recipients."}</DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-border bg-surface p-3">
          {contacts.map((contact) => <Badge key={contact.email} variant="secondary" className="font-normal">{contact.name || contact.structure || contact.email} · {contact.email}</Badge>)}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm"><span className="text-muted-foreground">{fr ? "Depuis" : "From"}</span>
            <select aria-label={fr ? "Boîte d'envoi" : "Sending mailbox"} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={mailboxId} onChange={(event) => setMailboxId(event.target.value)}>
              <option value="">{fr ? "Boîte par défaut" : "Default mailbox"}</option>
              {(mailboxData?.mailboxes ?? []).map((mailbox) => <option key={mailbox.id} value={mailbox.id}>{mailbox.label} — {mailbox.from_email}</option>)}
            </select>
          </label>
          <label className="block text-sm"><span className="text-muted-foreground">{fr ? "Modèle d'email" : "Email template"}</span>
            <select aria-label={fr ? "Modèle d'email" : "Email template"} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={templateId} onChange={(event) => applyTemplate(event.target.value)}>
              <option value="">{fr ? "Choisir un modèle (optionnel)" : "Pick a template (optional)"}</option>
              {(templateData?.templates ?? []).map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
            </select>
          </label>
        </div>
        <Input aria-label={fr ? "Objet" : "Subject"} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder={fr ? "Objet (ex. Relance — {{structure}})" : "Subject"} />
        <ClassicEditor key={editorKey} html={body} onChange={setBody} locale={fr ? "fr" : "en"} variables={["{{first_name|Bonjour}}", "{{last_name}}", "{{structure}}"]} />
        <Attachments items={files} onChange={setFiles} locale={fr ? "fr" : "en"} />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={send.isPending}>{fr ? "Annuler" : "Cancel"}</Button>
          <Button type="button" disabled={!contacts.length || !subject.trim() || !plain || send.isPending} onClick={() => send.mutate()}>{send.isPending ? (fr ? "Envoi en cours…" : "Sending…") : (fr ? `Envoyer ${contacts.length} email(s)` : `Send ${contacts.length} email(s)`)}</Button>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
