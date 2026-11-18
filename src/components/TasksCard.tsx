import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Pencil } from "lucide-react";
import { listTasks, listTeamMembers, createTask, setTaskDone, updateTask } from "@/lib/tasks.functions";

export function TasksCard({ fr, contactId, mine = false, title }: { fr: boolean; contactId?: string; mine?: boolean; title?: string }) {
  const qc = useQueryClient();
  const fList = useServerFn(listTasks), fTeam = useServerFn(listTeamMembers), fCreate = useServerFn(createTask), fDone = useServerFn(setTaskDone), fUpd = useServerFn(updateTask);
  const [edit, setEdit] = useState<{ id: string; subject: string; notes: string; dueAt: string; assignedTo: string } | null>(null);
  const save = useMutation({ mutationFn: () => fUpd({ data: { ...edit!, dueAt: edit!.dueAt || null } }), onSuccess: () => { setEdit(null); refresh(); toast.success(fr ? "Tâche modifiée" : "Task updated"); }, onError: (e) => toast.error((e as Error).message) });
  const key = ["tasks", contactId ?? "all", mine];
  const { data: tasks = [] } = useQuery({ queryKey: key, queryFn: () => fList({ data: { contactId, mine } }) });
  const { data: team = [] } = useQuery({ queryKey: ["team"], queryFn: () => fTeam() });
  const meId = team.find((m) => m.me)?.id ?? "";
  const [f, setF] = useState({ subject: "", dueAt: "", assignedTo: "" });
  const [showDone, setShowDone] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["tasks"] });
  const add = useMutation({
    mutationFn: () => fCreate({ data: { subject: f.subject, dueAt: f.dueAt || undefined, contactId, assignedTo: f.assignedTo || meId } }),
    onSuccess: () => { setF({ subject: "", dueAt: "", assignedTo: f.assignedTo }); refresh(); toast.success(fr ? "Tâche ajoutée" : "Task added"); },
    onError: (e) => toast.error((e as Error).message),
  });
  const done = useMutation({ mutationFn: (p: { id: string; done: boolean }) => fDone({ data: p }), onSuccess: refresh, onError: (e) => toast.error((e as Error).message) });
  const todo = tasks.filter((t) => !t.done), finished = tasks.filter((t) => t.done);
  const shown = showDone ? finished : todo;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">{title ?? (fr ? "Tâches" : "Tasks")}</CardTitle>
        <div className="flex gap-1 text-xs">
          <Button size="sm" variant={showDone ? "ghost" : "secondary"} onClick={() => setShowDone(false)}>{fr ? "À faire" : "To do"} ({todo.length})</Button>
          <Button size="sm" variant={showDone ? "secondary" : "ghost"} onClick={() => setShowDone(true)}>{fr ? "Effectuées" : "Done"} ({finished.length})</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
          <Input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder={fr ? "Nouvelle tâche…" : "New task…"} />
          <Input type="date" value={f.dueAt} onChange={(e) => setF({ ...f, dueAt: e.target.value })} className="sm:w-40" aria-label={fr ? "Échéance" : "Due date"} />
          <select aria-label={fr ? "Attribuer à" : "Assign to"} className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={f.assignedTo || meId} onChange={(e) => setF({ ...f, assignedTo: e.target.value })}>
            {team.map((m) => <option key={m.id} value={m.id}>{m.me ? (fr ? `Moi (${m.name})` : `Me (${m.name})`) : m.name}</option>)}
          </select>
          <Button disabled={!f.subject.trim() || !meId || add.isPending} onClick={() => add.mutate()}>{fr ? "Ajouter" : "Add"}</Button>
        </div>
        {shown.length === 0 && <p className="text-sm text-muted-foreground">{fr ? "Aucune tâche." : "No tasks."}</p>}
        {shown.map((t) => {
          const late = !t.done && t.due_at && new Date(t.due_at) < new Date();
          if (edit?.id === t.id) return (
            <div key={t.id} className="space-y-2 rounded-md border border-primary p-2">
              <Input value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} aria-label={fr ? "Titre" : "Title"} />
              <Input value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} placeholder={fr ? "Détails" : "Details"} />
              <div className="flex flex-wrap gap-2">
                <Input type="date" className="w-40" value={edit.dueAt} onChange={(e) => setEdit({ ...edit, dueAt: e.target.value })} />
                <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={edit.assignedTo} disabled={t.user_id !== meId} onChange={(e) => setEdit({ ...edit, assignedTo: e.target.value })}>
                  {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <Button size="sm" disabled={!edit.subject.trim() || save.isPending} onClick={() => save.mutate()}>{fr ? "Enregistrer" : "Save"}</Button>
                <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>{fr ? "Annuler" : "Cancel"}</Button>
              </div>
            </div>
          );
          return (
            <div key={t.id} className="flex items-start gap-2 rounded-md border border-border p-2 text-sm">
              <Checkbox className="mt-0.5" checked={t.done} onCheckedChange={(v) => done.mutate({ id: t.id, done: !!v })} aria-label={t.subject} />
              <div className="min-w-0 flex-1">
                <p className={t.done ? "text-muted-foreground line-through" : "font-medium"}>{t.subject}</p>
                <p className="text-xs text-muted-foreground">
                  {fr ? "Pour" : "For"} {t.to ?? "—"} · {fr ? "par" : "by"} {t.by}
                  {t.due_at && <span className={late ? " text-destructive" : ""}> · {fr ? "échéance" : "due"} {new Date(t.due_at).toLocaleDateString(fr ? "fr" : "en")}</span>}
                  {!contactId && t.contact && t.contact_id && <> · <Link to="/contact/$id" params={{ id: t.contact_id }} className="text-primary hover:underline">{t.contact}</Link></>}
                </p>
                {t.notes && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{t.notes}</p>}
              </div>
              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={fr ? "Modifier" : "Edit"} onClick={() => setEdit({ id: t.id, subject: t.subject, notes: t.notes ?? "", dueAt: t.due_at ? t.due_at.slice(0, 10) : "", assignedTo: t.assigned_to ?? meId })}><Pencil className="h-3.5 w-3.5" /></Button>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
