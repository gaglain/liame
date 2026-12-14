import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CalendarDays } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { addOrfeoTasksBatch } from "@/lib/orfeo.functions";
import type { LinkClickContact } from "@/lib/link-clicks";

export function LinkClickBatchTaskDialog({ fr, open, onOpenChange, contacts }: {
  fr: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contacts: LinkClickContact[];
}) {
  const qc = useQueryClient();
  const createTasks = useServerFn(addOrfeoTasksBatch);
  const linked = contacts.filter((contact) => contact.contactId && contact.orfeoLinked);
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [target, setTarget] = useState<"structure" | "contact">("structure");

  useEffect(() => {
    if (!open) return;
    setTitle(fr ? "Relance après clic" : "Follow up after click");
    setDueDate(new Date().toISOString().slice(0, 10));
    setTarget("structure");
  }, [open, fr]);

  const create = useMutation({
    mutationFn: () => createTasks({ data: { contactIds: linked.map((contact) => contact.contactId!), title: title.trim(), dueDate, target } }),
    onSuccess: (result) => {
      if (result.created > 0) {
        toast.success(fr ? `${result.created} tâche(s) créée(s) et synchronisée(s) avec Orfeo` : `${result.created} task(s) created and synced with Orfeo`);
        qc.invalidateQueries({ queryKey: ["orfeo-tasks"] });
        qc.invalidateQueries({ queryKey: ["orfeo-activity"] });
      }
      if (result.failed.length > 0) toast.warning(fr ? `${result.failed.length} tâche(s) non créée(s). ${result.failed[0]?.error ?? ""}` : `${result.failed.length} task(s) failed. ${result.failed[0]?.error ?? ""}`);
      onOpenChange(false);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : String(error)),
  });

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-xl">
      <DialogHeader>
        <DialogTitle>{fr ? `Créer ${linked.length} tâche(s) Orfeo` : `Create ${linked.length} Orfeo task(s)`}</DialogTitle>
        <DialogDescription>{fr ? "Une tâche distincte sera créée dans Orfeo pour chaque fiche sélectionnée, puis enregistrée dans le miroir Liame." : "A distinct Orfeo task is created for each selected record, then saved in Liame."}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-border bg-surface p-3">
          {linked.map((contact) => <Badge key={contact.email} variant="secondary" className="font-normal">{contact.structure || contact.name || contact.email}</Badge>)}
        </div>
        {linked.length < contacts.length && <p className="text-sm text-warning-foreground">{fr ? `${contacts.length - linked.length} contact(s) sans liaison Orfeo seront ignorés.` : `${contacts.length - linked.length} contact(s) without an Orfeo link will be skipped.`}</p>}
        <label className="block text-sm"><span className="font-medium">{fr ? "Nom des tâches" : "Task title"}</span><Input className="mt-1.5" value={title} maxLength={220} onChange={(event) => setTitle(event.target.value)} aria-label={fr ? "Nom des tâches" : "Task title"} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm"><span className="font-medium">{fr ? "Échéance" : "Due date"}</span><div className="relative mt-1.5"><CalendarDays className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input type="date" className="pl-9" value={dueDate} onChange={(event) => setDueDate(event.target.value)} aria-label={fr ? "Échéance" : "Due date"} /></div></label>
          <label className="block text-sm"><span className="font-medium">{fr ? "Rattacher à" : "Link to"}</span><select className="mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={target} onChange={(event) => setTarget(event.target.value as "structure" | "contact")} aria-label={fr ? "Rattacher à" : "Link to"}><option value="structure">{fr ? "La structure" : "Organisation"}</option><option value="contact">{fr ? "Le contact" : "Contact"}</option></select></label>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={create.isPending}>{fr ? "Annuler" : "Cancel"}</Button>
          <Button type="button" onClick={() => create.mutate()} disabled={!linked.length || !title.trim() || !dueDate || create.isPending}>{create.isPending ? (fr ? "Création dans Orfeo…" : "Creating in Orfeo…") : (fr ? "Créer les tâches" : "Create tasks")}</Button>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
