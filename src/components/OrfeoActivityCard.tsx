import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { addOrfeoNote, addOrfeoTask, getContactOrfeoActivity, getOrfeoSyncStatus, runOrfeoSync, setOrfeoTaskDone } from "@/lib/orfeo.functions";

export function OrfeoActivityCard({ contactId, fr, locale }: { contactId: string; fr: boolean; locale: string }) {
  const qc = useQueryClient();
  const fetchAct = useServerFn(getContactOrfeoActivity);
  const fetchStatus = useServerFn(getOrfeoSyncStatus);
  const addTask = useServerFn(addOrfeoTask);
  const toggle = useServerFn(setOrfeoTaskDone);
  const addNote = useServerFn(addOrfeoNote);
  const sync = useServerFn(runOrfeoSync);
  const key = ["orfeo-activity", contactId];
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchAct({ data: { contactId } }) });
  const { data: status } = useQuery({ queryKey: ["orfeo-sync-status"], queryFn: () => fetchStatus() });
  const [task, setTask] = useState({ title: "", due: "" });
  const [note, setNote] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const onErr = (e: unknown) => toast.error((e as Error).message);
  const taskM = useMutation({
    mutationFn: () => addTask({ data: { contactId, title: task.title, ...(task.due ? { dueDate: task.due } : {}) } }),
    onSuccess: () => { setTask({ title: "", due: "" }); refresh(); toast.success(fr ? "Tâche créée dans Orfeo" : "Task created in Orfeo"); },
    onError: onErr,
  });
  const toggleM = useMutation({ mutationFn: (v: { taskId: string; done: boolean }) => toggle({ data: v }), onSuccess: refresh, onError: onErr });
  const noteM = useMutation({
    mutationFn: () => addNote({ data: { contactId, content: note } }),
    onSuccess: () => { setNote(""); refresh(); toast.success(fr ? "Note ajoutée dans Orfeo" : "Note added in Orfeo"); },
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
        {!data?.linked ? (
          <p className="text-sm text-muted-foreground">{fr ? "Ce contact n'est pas relié à une fiche Orfeo." : "This contact isn't linked to Orfeo."}</p>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-2">
              <p className="text-sm font-medium">{fr ? "Tâches" : "Tasks"} ({data.tasks.length})</p>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (task.title.trim()) taskM.mutate(); }}>
                <Input placeholder={fr ? "Nouvelle tâche" : "New task"} value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} />
                <Input type="date" className="w-40" value={task.due} onChange={(e) => setTask({ ...task, due: e.target.value })} />
                <Button type="submit" disabled={taskM.isPending || !task.title.trim()}>{fr ? "Ajouter" : "Add"}</Button>
              </form>
              {data.tasks.length === 0 && <p className="text-sm text-muted-foreground">{fr ? "Aucune tâche." : "No task."}</p>}
              {data.tasks.map((t) => (
                <label key={t.id} className="flex items-start gap-2 rounded-md border border-border px-3 py-2 text-sm">
                  <Checkbox checked={t.done} disabled={toggleM.isPending} onCheckedChange={(v) => toggleM.mutate({ taskId: t.id, done: Boolean(v) })} />
                  <span className="flex-1">
                    <span className={t.done ? "text-muted-foreground line-through" : ""}>{t.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {[t.due_date && new Date(t.due_date).toLocaleDateString(locale), t.assigned && `→ ${t.assigned}`, t.by && `${fr ? "par" : "by"} ${t.by}`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Notes ({data.notes.length})</p>
              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) noteM.mutate(); }}>
                <Textarea rows={2} placeholder={fr ? "Nouvelle note" : "New note"} value={note} onChange={(e) => setNote(e.target.value)} />
                <Button type="submit" size="sm" disabled={noteM.isPending || !note.trim()}>{fr ? "Ajouter la note" : "Add note"}</Button>
              </form>
              {data.notes.length === 0 && <p className="text-sm text-muted-foreground">{fr ? "Aucune note." : "No note."}</p>}
              {data.notes.map((n) => (
                <div key={n.id} className="rounded-md border border-border px-3 py-2 text-sm">
                  <p className="whitespace-pre-wrap">{n.content}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{[n.date && new Date(n.date).toLocaleString(locale), n.by].filter(Boolean).join(" · ")}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
