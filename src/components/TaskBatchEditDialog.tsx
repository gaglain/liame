import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateTask } from "@/lib/tasks.functions";
import { updateOrfeoTask } from "@/lib/orfeo.functions";
import { applyBatchTaskEdit, type BatchTaskEditInput, type UnifiedTask } from "@/lib/task-groups";

export function TaskBatchEditDialog({
  fr,
  open,
  onOpenChange,
  tasks,
  fallbackAssigneeId,
  onSaved,
}: {
  fr: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: UnifiedTask[];
  fallbackAssigneeId: string;
  onSaved: () => void;
}) {
  const fUpd = useServerFn(updateTask);
  const fOrfeoUpd = useServerFn(updateOrfeoTask);
  const [title, setTitle] = useState("");
  const [dateMode, setDateMode] = useState<BatchTaskEditInput["dateMode"]>("keep");
  const [dueDate, setDueDate] = useState("");

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setDateMode("keep");
    setDueDate("");
  }, [open]);

  const save = useMutation({
    mutationFn: async () => {
      let updated = 0;
      const failed: string[] = [];
      for (const item of tasks) {
        const next = applyBatchTaskEdit(item, { title, dateMode, dueDate });
        try {
          if (item.source === "liame") {
            const assignedTo = item.assignedId ?? fallbackAssigneeId;
            if (!assignedTo) throw new Error(fr ? "Aucun responsable disponible" : "No assignee available");
            await fUpd({
              data: {
                id: item.id,
                subject: next.title,
                notes: item.notes ?? "",
                dueAt: next.dueDate,
                assignedTo,
              },
            });
          } else {
            await fOrfeoUpd({ data: { taskId: item.id, title: next.title, dueDate: next.dueDate } });
          }
          updated += 1;
        } catch (error) {
          failed.push(`${item.title} : ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      return { updated, failed };
    },
    onSuccess: ({ updated, failed }) => {
      if (updated > 0) {
        onSaved();
        toast.success(fr ? `${updated} tâche(s) modifiée(s), sans changer leur statut` : `${updated} task(s) updated without changing their status`);
        onOpenChange(false);
      }
      if (failed.length > 0) {
        const message = fr
          ? `${failed.length} tâche(s) non modifiée(s). ${failed[0] ?? ""}`
          : `${failed.length} task(s) could not be updated. ${failed[0] ?? ""}`;
        if (updated > 0) toast.warning(message);
        else toast.error(message);
      }
    },
  });

  const hasChanges = Boolean(title.trim()) || dateMode !== "keep";
  const allDone = tasks.length > 0 && tasks.every((task) => task.done);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-5 w-5 text-primary" />
            {allDone
              ? (fr ? "Tâches effectuées : les modifier ?" : "Completed tasks: edit them?")
              : (fr ? `Modifier ${tasks.length} tâche(s) en lot` : `Edit ${tasks.length} task(s) in batch`)}
          </DialogTitle>
          <DialogDescription>
            {fr
              ? "Choisissez uniquement les changements à appliquer. Le statut à faire ou effectuée de chaque tâche est conservé."
              : "Choose only the changes to apply. Each task keeps its to-do or completed status."}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border border-border bg-surface p-3 text-sm">
          <p className="font-medium">{fr ? `${tasks.length} tâche(s) concernée(s)` : `${tasks.length} selected task(s)`}</p>
          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
            {tasks.slice(0, 4).map((task) => task.title).join(" · ")}
            {tasks.length > 4 ? ` · +${tasks.length - 4}` : ""}
          </p>
        </div>

        <label className="block text-sm">
          <span className="font-medium">{fr ? "Nouveau nom commun (facultatif)" : "New shared title (optional)"}</span>
          <Input
            className="mt-1.5"
            value={title}
            maxLength={160}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={fr ? "Vide : conserver le nom de chaque tâche" : "Blank: keep each task title"}
            aria-label={fr ? "Nouveau nom commun" : "New shared title"}
          />
          <span className="mt-1 block text-xs text-muted-foreground">
            {fr ? "Exemple : Relance 4 — programmation 2027" : "Example: Follow-up 4 — 2027 booking"}
          </span>
        </label>

        <div className="space-y-2">
          <label className="block text-sm">
            <span className="font-medium">{fr ? "Échéance" : "Due date"}</span>
            <select
              className="mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={dateMode}
              onChange={(event) => setDateMode(event.target.value as BatchTaskEditInput["dateMode"])}
              aria-label={fr ? "Modification de l'échéance" : "Due date change"}
            >
              <option value="keep">{fr ? "Conserver la date de chaque tâche" : "Keep each task date"}</option>
              <option value="set">{fr ? "Définir une nouvelle date commune" : "Set a new shared date"}</option>
              <option value="clear">{fr ? "Retirer l'échéance" : "Remove due date"}</option>
            </select>
          </label>
          {dateMode === "set" && (
            <div className="relative">
              <CalendarDays className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                type="date"
                className="pl-9"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                aria-label={fr ? "Nouvelle échéance commune" : "New shared due date"}
              />
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            {allDone ? (fr ? "Non, terminer" : "No, finish") : (fr ? "Annuler" : "Cancel")}
          </Button>
          <Button
            type="button"
            disabled={!hasChanges || (dateMode === "set" && !dueDate) || save.isPending || tasks.length === 0}
            onClick={() => save.mutate()}
          >
            {save.isPending ? (fr ? "Modification…" : "Saving…") : (fr ? "Appliquer aux tâches" : "Apply to tasks")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
