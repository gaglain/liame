import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { RefreshCw, Pencil, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { addOrfeoNote, addOrfeoTask, deleteOrfeoNote, getContactOrfeoActivity, getOrfeoSyncStatus, runOrfeoSync, setOrfeoTaskDone, updateOrfeoTask } from "@/lib/orfeo.functions";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export function OrfeoActivityCard({ contactId, fr, locale }: { contactId: string; fr: boolean; locale: string }) {
  const qc = useQueryClient();
  const fetchAct = useServerFn(getContactOrfeoActivity);
  const fetchStatus = useServerFn(getOrfeoSyncStatus);
  const addTask = useServerFn(addOrfeoTask);
  const toggle = useServerFn(setOrfeoTaskDone);
  const addNote = useServerFn(addOrfeoNote);
  const removeNote = useServerFn(deleteOrfeoNote);
  const [noteToDelete, setNoteToDelete] = useState<string | null>(null);
  const sync = useServerFn(runOrfeoSync);
  const updTask = useServerFn(updateOrfeoTask);
  const [et, setEt] = useState<{ taskId: string; title: string; due: string } | null>(null);
  const key = ["orfeo-activity", contactId];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => fetchAct({ data: { contactId } }) });
  const { data: status } = useQuery({ queryKey: ["orfeo-sync-status"], queryFn: () => fetchStatus() });
  const [task, setTask] = useState<{ title: string; due: string; target: "structure" | "contact" }>({ title: "", due: "", target: "structure" });
  const [note, setNote] = useState("");
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["orfeo-tasks"] });
  };
  const onErr = (e: unknown) => toast.error((e as Error).message);
  const bothLinked = Boolean(data?.structure && data?.person);
  const taskM = useMutation({
    mutationFn: () => addTask({
      data: {
        contactId,
        title: task.title,
        ...(task.due ? { dueDate: task.due } : {}),
        ...(bothLinked ? { target: task.target } : {}),
      },
    }),
    onSuccess: () => { setTask((t) => ({ ...t, title: "", due: "" })); refresh(); toast.success(fr ? "Tâche créée dans Orfeo" : "Task created in Orfeo"); },
    onError: onErr,
  });
  const toggleM = useMutation({ mutationFn: (v: { taskId: string; done: boolean }) => toggle({ data: v }), onSuccess: refresh, onError: onErr });
  const noteM = useMutation({
    mutationFn: () => addNote({ data: { contactId, content: note } }),
    onSuccess: () => { setNote(""); refresh(); toast.success(fr ? "Note ajoutée dans Orfeo" : "Note added in Orfeo"); },
    onError: onErr,
  });
  const etM = useMutation({
    mutationFn: () => {
      if (!et) throw new Error("Aucune tâche sélectionnée");
      return updTask({ data: { taskId: et.taskId, title: et.title, dueDate: et.due || null } });
    },
    onSuccess: () => { setEt(null); refresh(); toast.success(fr ? "Tâche modifiée dans Orfeo" : "Task updated in Orfeo"); }, onError: onErr,
  });
  const deleteM = useMutation({
    mutationFn: (noteId: string) => removeNote({ data: { noteId } }),
    onSuccess: () => { setNoteToDelete(null); qc.invalidateQueries({ queryKey: ["orfeo-activity"] }); qc.invalidateQueries({ queryKey: ["orfeo-records"] }); toast.success(fr ? "Note supprimée dans Orfeo et Liame" : "Note deleted in Orfeo and Liame"); },
    onError: onErr,
  });
  const syncM = useMutation({
    mutationFn: () => sync(),
    onSuccess: (r) => { qc.invalidateQueries(); toast.success(fr ? `Synchronisé · ${r.imported} nouveaux contacts` : `Synced · ${r.imported} new contacts`); if (r.errors.length) toast.warning(r.errors.join(" · ").slice(0, 300)); },
    onError: onErr,
  });
  if (!status?.connected) return null;

  return (
    <Card className="lg:col-span-3">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">{fr ? "Tâches et notes Orfeo" : "Orfeo tasks & notes"}</CardTitle>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {fr ? "Dernière synchro" : "Last sync"} : {status.last_sync_at ? new Date(status.last_sync_at).toLocaleString(locale) : "—"}
          <Button size="sm" variant="outline" disabled={syncM.isPending} onClick={() => syncM.mutate()}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncM.isPending ? "animate-spin" : ""}`} /> {fr ? "Synchroniser" : "Sync"}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">{fr ? "Chargement…" : "Loading…"}</p>
        ) : !data?.linked ? (
          <p className="text-sm text-muted-foreground">{fr ? "Ce contact n'est pas relié à une fiche Orfeo." : "This contact isn't linked to Orfeo."}</p>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-2">
              <p className="text-sm font-medium">{fr ? "Tâches" : "Tasks"} ({data.tasks.length})</p>
              <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (task.title.trim()) taskM.mutate(); }}>
                <Input className="min-w-[160px] flex-1" placeholder={fr ? "Nouvelle tâche" : "New task"} value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} />
                {bothLinked && (
                  <select
                    aria-label={fr ? "Rattacher la tâche à" : "Attach task to"}
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    value={task.target}
                    onChange={(e) => setTask({ ...task, target: e.target.value as "structure" | "contact" })}
                  >
                    <option value="structure">{fr ? "Structure" : "Organization"}</option>
                    <option value="contact">{fr ? "Contact" : "Contact"}</option>
                  </select>
                )}
                <Input type="date" className="w-40" value={task.due} onChange={(e) => setTask({ ...task, due: e.target.value })} />
                <Button type="submit" disabled={taskM.isPending || !task.title.trim()}>{fr ? "Ajouter" : "Add"}</Button>
              </form>
              {data.tasks.length === 0 && <p className="text-sm text-muted-foreground">{fr ? "Aucune tâche." : "No task."}</p>}
              {data.tasks.map((t) => et?.taskId === t.id ? (
                <div key={t.id} className="flex flex-wrap gap-2 rounded-md border border-primary p-2">
                  <Input className="flex-1" value={et.title} onChange={(e) => setEt({ ...et, title: e.target.value })} />
                  <Input type="date" className="w-40" value={et.due} onChange={(e) => setEt({ ...et, due: e.target.value })} />
                  <Button size="sm" disabled={etM.isPending || !et.title.trim()} onClick={() => etM.mutate()}>{fr ? "Enregistrer" : "Save"}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEt(null)}>{fr ? "Annuler" : "Cancel"}</Button>
                </div>
              ) : (
                <label key={t.id} className="flex items-start gap-2 rounded-md border border-border px-3 py-2 text-sm">
                  <Checkbox checked={t.done} disabled={toggleM.isPending} onCheckedChange={(v) => toggleM.mutate({ taskId: t.id, done: Boolean(v) })} />
                  <span className="flex-1">
                    <span className={t.done ? "text-muted-foreground line-through" : ""}>{t.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {[
                        t.targetType === "structure" ? (fr ? "Structure" : "Organization") : t.targetType === "contact" ? "Contact" : null,
                        t.due_date && new Date(t.due_date).toLocaleDateString(locale),
                        t.assigned && `→ ${t.assigned}`,
                        t.by && `${fr ? "par" : "by"} ${t.by}`,
                      ].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label={fr ? "Modifier" : "Edit"} onClick={(e) => { e.preventDefault(); setEt({ taskId: t.id, title: t.title, due: t.due_date ? String(t.due_date).slice(0, 10) : "" }); }}><Pencil className="h-3.5 w-3.5" /></Button>
                </label>
              ))}
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Notes ({data.notes.length})</p>
              <p className="text-xs text-muted-foreground">{fr ? "La modification est actuellement refusée par Orfeo. Pour modifier une note ou sa confidentialité, ouvrez Orfeo. Une note privée y appartient au propriétaire de la clé de connexion, pas nécessairement à votre compte Liame." : "Orfeo currently rejects note edits. Edit content or privacy in Orfeo. Private notes belong to the connection key owner, not necessarily your Liame account."}</p>
              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) noteM.mutate(); }}>
                <Textarea rows={2} placeholder={fr ? "Nouvelle note" : "New note"} value={note} onChange={(e) => setNote(e.target.value)} />
                <Button type="submit" size="sm" disabled={noteM.isPending || !note.trim()}>{fr ? "Ajouter la note" : "Add note"}</Button>
              </form>
              {data.notes.length === 0 && <p className="text-sm text-muted-foreground">{fr ? "Aucune note." : "No note."}</p>}
              {data.notes.map((n) => (
                <div key={n.id} className="group relative rounded-md border border-border px-3 py-2 text-sm">
                  <div className="flex items-start gap-2">
                    <p className="flex-1 min-w-0 whitespace-pre-wrap break-words">{n.content}</p>
                    <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" disabled={deleteM.isPending} aria-label={fr ? "Supprimer la note" : "Delete note"} title={fr ? "Supprimer la note" : "Delete note"} onClick={() => setNoteToDelete(n.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{[n.date && new Date(n.date).toLocaleString(locale), n.by].filter(Boolean).join(" · ")}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
      <AlertDialog open={noteToDelete !== null} onOpenChange={(open) => { if (!open && !deleteM.isPending) setNoteToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{fr ? "Supprimer cette note ?" : "Delete this note?"}</AlertDialogTitle>
            <AlertDialogDescription>{fr ? "Elle sera définitivement supprimée dans Orfeo et dans Liame. Cette action est irréversible et dépend des droits de votre clé Orfeo." : "It will be permanently deleted in Orfeo and Liame. This cannot be undone and requires permission from your Orfeo key."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteM.isPending}>{fr ? "Annuler" : "Cancel"}</AlertDialogCancel>
            <AlertDialogAction disabled={deleteM.isPending} onClick={(e) => { e.preventDefault(); if (noteToDelete) deleteM.mutate(noteToDelete); }}>{deleteM.isPending ? (fr ? "Suppression…" : "Deleting…") : (fr ? "Supprimer" : "Delete")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
