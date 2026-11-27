import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Pencil, RefreshCw } from "lucide-react";
import { listTasks, listTeamMembers, createTask, setTaskDone, updateTask } from "@/lib/tasks.functions";
import { getOrfeoSyncStatus, listOrfeoTasks, runOrfeoSync, setOrfeoTaskDone, updateOrfeoTask } from "@/lib/orfeo.functions";

type TaskSource = "all" | "liame" | "orfeo";

export function TasksCard({ fr, contactId, mine = false, title }: { fr: boolean; contactId?: string; mine?: boolean; title?: string }) {
  const qc = useQueryClient();
  const fList = useServerFn(listTasks), fTeam = useServerFn(listTeamMembers), fCreate = useServerFn(createTask), fDone = useServerFn(setTaskDone), fUpd = useServerFn(updateTask);
  const fOrfeoStatus = useServerFn(getOrfeoSyncStatus), fOrfeoList = useServerFn(listOrfeoTasks), fOrfeoDone = useServerFn(setOrfeoTaskDone), fOrfeoUpd = useServerFn(updateOrfeoTask), fOrfeoSync = useServerFn(runOrfeoSync);
  const [edit, setEdit] = useState<{ id: string; subject: string; notes: string; dueAt: string; assignedTo: string } | null>(null);
  const [editOrfeo, setEditOrfeo] = useState<{ taskId: string; title: string; due: string } | null>(null);
  const [source, setSource] = useState<TaskSource>("all");
  const [orfeoAssignee, setOrfeoAssignee] = useState<string>("me");
  const [search, setSearch] = useState("");
  const [orfeoLimit, setOrfeoLimit] = useState(50);
  const save = useMutation({ mutationFn: () => fUpd({ data: { ...edit!, dueAt: edit!.dueAt || null } }), onSuccess: () => { setEdit(null); refresh(); toast.success(fr ? "Tâche modifiée" : "Task updated"); }, onError: (e) => toast.error((e as Error).message) });
  const key = ["tasks", contactId ?? "all", mine];
  const { data: tasks = [] } = useQuery({ queryKey: key, queryFn: () => fList({ data: { contactId, mine } }) });
  const { data: team = [] } = useQuery({ queryKey: ["team"], queryFn: () => fTeam() });
  const meId = team.find((m) => m.me)?.id ?? "";
  const [f, setF] = useState({ subject: "", dueAt: "", assignedTo: "" });
  const [showDone, setShowDone] = useState(false);
  const includeOrfeo = !contactId;
  const { data: orfeoStatus } = useQuery({ queryKey: ["orfeo-sync-status"], queryFn: () => fOrfeoStatus(), enabled: includeOrfeo });
  const orfeoConnected = Boolean(includeOrfeo && orfeoStatus?.connected);
  const { data: orfeoData } = useQuery({
    queryKey: ["orfeo-tasks", showDone, orfeoAssignee, search, orfeoLimit],
    queryFn: () => fOrfeoList({ data: { done: showDone, assignee: orfeoAssignee, search: search.trim() || undefined, limit: orfeoLimit } }),
    enabled: orfeoConnected,
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["tasks"] });
    if (orfeoConnected) {
      qc.invalidateQueries({ queryKey: ["orfeo-tasks"] });
      qc.invalidateQueries({ queryKey: ["orfeo-activity"] });
    }
  };
  const add = useMutation({
    mutationFn: () => fCreate({ data: { subject: f.subject, dueAt: f.dueAt || undefined, contactId, assignedTo: f.assignedTo || meId } }),
    onSuccess: () => { setF({ subject: "", dueAt: "", assignedTo: f.assignedTo }); refresh(); toast.success(fr ? "Tâche ajoutée" : "Task added"); },
    onError: (e) => toast.error((e as Error).message),
  });
  const done = useMutation({ mutationFn: (p: { id: string; done: boolean }) => fDone({ data: p }), onSuccess: refresh, onError: (e) => toast.error((e as Error).message) });
  const orfeoDone = useMutation({ mutationFn: (p: { taskId: string; done: boolean }) => fOrfeoDone({ data: p }), onSuccess: refresh, onError: (e) => toast.error((e as Error).message) });
  const orfeoSave = useMutation({
    mutationFn: () => fOrfeoUpd({ data: { taskId: editOrfeo!.taskId, title: editOrfeo!.title, dueDate: editOrfeo!.due || null } }),
    onSuccess: () => { setEditOrfeo(null); refresh(); toast.success(fr ? "Tâche modifiée dans Orfeo" : "Task updated in Orfeo"); },
    onError: (e) => toast.error((e as Error).message),
  });
  const orfeoSyncM = useMutation({
    mutationFn: () => fOrfeoSync(),
    onSuccess: () => { qc.invalidateQueries(); toast.success(fr ? "Tâches Orfeo synchronisées" : "Orfeo tasks synced"); },
    onError: (e) => toast.error((e as Error).message),
  });
  const todo = tasks.filter((t) => !t.done), finished = tasks.filter((t) => t.done);
  const q = search.trim().toLowerCase();
  const liameShown = (showDone ? finished : todo).filter((t) => !q || `${t.subject} ${t.contact ?? ""} ${t.to ?? ""}`.toLowerCase().includes(q));
  const orfeoShown = orfeoConnected && source !== "liame" ? (orfeoData?.tasks ?? []) : [];
  const showLiame = source !== "orfeo";
  const todoTotal = (showLiame ? todo.length : 0) + (orfeoConnected && source !== "liame" ? (orfeoData?.todoCount ?? 0) : 0);
  const doneTotal = (showLiame ? finished.length : 0) + (orfeoConnected && source !== "liame" ? (orfeoData?.doneCount ?? 0) : 0);
  const locale = fr ? "fr" : "en";

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">{title ?? (fr ? "Tâches" : "Tasks")}</CardTitle>
        <div className="flex flex-wrap items-center gap-1 text-xs">
          {orfeoConnected && (
            <div className="mr-1 flex rounded-md border border-border p-0.5">
              {(["all", "liame", "orfeo"] as const).map((s) => (
                <Button key={s} size="sm" variant={source === s ? "secondary" : "ghost"} className="h-7 px-2 text-xs" onClick={() => setSource(s)}>
                  {s === "all" ? (fr ? "Toutes" : "All") : s === "liame" ? "Liame" : "Orfeo"}
                </Button>
              ))}
            </div>
          )}
          <Button size="sm" variant={showDone ? "ghost" : "secondary"} onClick={() => setShowDone(false)}>{fr ? "À faire" : "To do"} ({todoTotal})</Button>
          <Button size="sm" variant={showDone ? "secondary" : "ghost"} onClick={() => setShowDone(true)}>{fr ? "Effectuées" : "Done"} ({doneTotal})</Button>
          {orfeoConnected && (
            <Button size="sm" variant="outline" disabled={orfeoSyncM.isPending} onClick={() => orfeoSyncM.mutate()}>
              <RefreshCw className={`h-3.5 w-3.5 ${orfeoSyncM.isPending ? "animate-spin" : ""}`} /> {fr ? "Synchro Orfeo" : "Sync Orfeo"}
            </Button>
          )}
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
        {orfeoConnected && (
          <div className="flex flex-wrap gap-2">
            <Input
              className="min-w-[200px] flex-1"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setOrfeoLimit(50); }}
              placeholder={fr ? "Filtrer les tâches (titre, structure, contact, responsable)…" : "Filter tasks (title, organization, contact, assignee)…"}
            />
            {source !== "liame" && (
              <select
                aria-label={fr ? "Responsable Orfeo" : "Orfeo assignee"}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                value={orfeoAssignee}
                onChange={(e) => { setOrfeoAssignee(e.target.value); setOrfeoLimit(50); }}
              >
                <option value="me">
                  {orfeoData?.matchedOrfeoUser
                    ? (fr ? `Mes tâches Orfeo (${orfeoData.matchedOrfeoUser.name})` : `My Orfeo tasks (${orfeoData.matchedOrfeoUser.name})`)
                    : (fr ? "Mes tâches Orfeo" : "My Orfeo tasks")}
                </option>
                <option value="all">{fr ? "Toute l'équipe Orfeo" : "Whole Orfeo team"}</option>
                {(orfeoData?.assignees ?? []).map((a) => (
                  <option key={a.pk} value={a.pk}>{a.name}</option>
                ))}
              </select>
            )}
          </div>
        )}
        {(showLiame ? liameShown.length : 0) + orfeoShown.length === 0 && <p className="text-sm text-muted-foreground">{fr ? "Aucune tâche." : "No tasks."}</p>}
        {showLiame && liameShown.map((t) => {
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
        {orfeoShown.map((t) => {
          const late = !t.done && t.due_date && new Date(t.due_date) < new Date();
          if (editOrfeo?.taskId === t.id) return (
            <div key={`orfeo-${t.id}`} className="flex flex-wrap gap-2 rounded-md border border-primary p-2">
              <Input className="min-w-[180px] flex-1" value={editOrfeo.title} onChange={(e) => setEditOrfeo({ ...editOrfeo, title: e.target.value })} aria-label={fr ? "Titre" : "Title"} />
              <Input type="date" className="w-40" value={editOrfeo.due} onChange={(e) => setEditOrfeo({ ...editOrfeo, due: e.target.value })} />
              <Button size="sm" disabled={!editOrfeo.title.trim() || orfeoSave.isPending} onClick={() => orfeoSave.mutate()}>{fr ? "Enregistrer" : "Save"}</Button>
              <Button size="sm" variant="ghost" onClick={() => setEditOrfeo(null)}>{fr ? "Annuler" : "Cancel"}</Button>
            </div>
          );
          return (
            <div key={`orfeo-${t.id}`} className="flex items-start gap-2 rounded-md border border-border p-2 text-sm">
              <Checkbox className="mt-0.5" checked={t.done} disabled={orfeoDone.isPending} onCheckedChange={(v) => orfeoDone.mutate({ taskId: t.id, done: Boolean(v) })} aria-label={t.title} />
              <div className="min-w-0 flex-1">
                <p className={t.done ? "text-muted-foreground line-through" : "font-medium"}>{t.title}</p>
                <p className="text-xs text-muted-foreground">
                  <span>Orfeo · {t.targetType === "structure" ? (fr ? "Structure" : "Organization") : "Contact"}</span>
                  {t.assigned && <> · → {t.assigned}</>}
                  {t.by && <> · {fr ? "par" : "by"} {t.by}</>}
                  {t.due_date && <span className={late ? " text-destructive" : ""}> · {fr ? "échéance" : "due"} {new Date(t.due_date).toLocaleDateString(locale)}</span>}
                  {t.contactId && t.entityName && <> · <Link to="/contact/$id" params={{ id: t.contactId }} className="text-primary hover:underline">{t.entityName}</Link></>}
                  {!t.contactId && t.entityName && <> · {t.entityName}</>}
                </p>
              </div>
              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={fr ? "Modifier" : "Edit"} onClick={() => setEditOrfeo({ taskId: t.id, title: t.title, due: t.due_date ? String(t.due_date).slice(0, 10) : "" })}><Pencil className="h-3.5 w-3.5" /></Button>
            </div>
          );
        })}
        {orfeoConnected && source !== "liame" && orfeoData?.hasMore && (
          <Button size="sm" variant="outline" className="w-full" onClick={() => setOrfeoLimit((n) => Math.min(200, n + 50))}>
            {fr ? `Afficher plus (${orfeoShown.length} / ${orfeoData.total})` : `Show more (${orfeoShown.length} / ${orfeoData.total})`}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
