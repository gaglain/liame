import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, ChevronDown, ChevronRight, Circle, Mail, Pencil, Plus, RefreshCw, Search, CheckSquare, Trash2, X } from "lucide-react";
import { listTasks, listTeamMembers, createTask, setTaskDone, updateTask, deleteTask } from "@/lib/tasks.functions";
import { getContactOrfeoActivity, getOrfeoSyncStatus, listOrfeoTasks, runOrfeoSync, setOrfeoTaskDone, updateOrfeoTask, deleteOrfeoTask } from "@/lib/orfeo.functions";
import { classifyTaskDueDate, completedTasksForBatchEdit, formatTaskDueLabel, initialsOf, type TaskBucket, type UnifiedTask } from "@/lib/task-groups";
import { TaskBatchEmailDialog } from "@/components/TaskBatchEmailDialog";
import { TaskBatchEditDialog } from "@/components/TaskBatchEditDialog";
import { OrfeoEntityDialog } from "@/components/OrfeoEntityDialog";

type TaskSource = "all" | "liame" | "orfeo";
const BUCKETS: TaskBucket[] = ["overdue", "today", "week", "later", "none"];
const INITIAL_PER_BUCKET = 6;

export function TasksCard({ fr, contactId, mine = false, title }: { fr: boolean; contactId?: string; mine?: boolean; title?: string }) {
  const qc = useQueryClient();
  const fList = useServerFn(listTasks), fTeam = useServerFn(listTeamMembers), fCreate = useServerFn(createTask), fDone = useServerFn(setTaskDone), fUpd = useServerFn(updateTask), fDel = useServerFn(deleteTask);
  const fOrfeoStatus = useServerFn(getOrfeoSyncStatus), fOrfeoList = useServerFn(listOrfeoTasks), fContactOrfeo = useServerFn(getContactOrfeoActivity), fOrfeoDone = useServerFn(setOrfeoTaskDone), fOrfeoUpd = useServerFn(updateOrfeoTask), fOrfeoDel = useServerFn(deleteOrfeoTask), fOrfeoSync = useServerFn(runOrfeoSync);
  const [edit, setEdit] = useState<{ id: string; subject: string; notes: string; dueAt: string; assignedTo: string } | null>(null);
  const [editOrfeo, setEditOrfeo] = useState<{ taskId: string; title: string; due: string } | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [source, setSource] = useState<TaskSource>("all");
  const [orfeoAssignee, setOrfeoAssignee] = useState<string>("me");
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(Boolean(contactId));
  const [orfeoCard, setOrfeoCard] = useState<{ objectId: string; kind: "structure" | "contact" } | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [batchEmailOpen, setBatchEmailOpen] = useState(false);
  const [batchEditOpen, setBatchEditOpen] = useState(false);
  const [batchEditTasks, setBatchEditTasks] = useState<UnifiedTask[]>([]);
  const [collapsed, setCollapsed] = useState<Record<TaskBucket, boolean>>({ overdue: false, today: false, week: false, later: false, none: false });
  const [bucketLimits, setBucketLimits] = useState<Record<TaskBucket, number>>({ overdue: INITIAL_PER_BUCKET, today: INITIAL_PER_BUCKET, week: INITIAL_PER_BUCKET, later: INITIAL_PER_BUCKET, none: INITIAL_PER_BUCKET });
  const [orfeoLimit, setOrfeoLimit] = useState(150);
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
  const { data: contactOrfeo } = useQuery({
    queryKey: ["orfeo-activity", contactId],
    queryFn: () => fContactOrfeo({ data: { contactId: contactId! } }),
    enabled: Boolean(contactId),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["tasks"] });
    qc.invalidateQueries({ queryKey: ["orfeo-activity"] });
    if (orfeoConnected) {
      qc.invalidateQueries({ queryKey: ["orfeo-tasks"] });
    }
  };
  const add = useMutation({
    mutationFn: () => fCreate({ data: { subject: f.subject, dueAt: f.dueAt || undefined, contactId, assignedTo: f.assignedTo || meId } }),
    onSuccess: () => { setF({ subject: "", dueAt: "", assignedTo: f.assignedTo }); if (!contactId) setShowAdd(false); refresh(); toast.success(fr ? "Tâche ajoutée" : "Task added"); },
    onError: (e) => toast.error((e as Error).message),
  });
  const done = useMutation({ mutationFn: (p: { id: string; done: boolean }) => fDone({ data: p }), onSuccess: refresh, onError: (e) => toast.error((e as Error).message) });
  const orfeoDone = useMutation({ mutationFn: (p: { taskId: string; done: boolean }) => fOrfeoDone({ data: p }), onSuccess: refresh, onError: (e) => toast.error((e as Error).message) });
  const orfeoSave = useMutation({
    mutationFn: () => fOrfeoUpd({ data: { taskId: editOrfeo!.taskId, title: editOrfeo!.title, dueDate: editOrfeo!.due || null } }),
    onSuccess: () => { setEditOrfeo(null); refresh(); toast.success(fr ? "Tâche modifiée dans Orfeo" : "Task updated in Orfeo"); },
    onError: (e) => toast.error((e as Error).message),
  });
  const delTask = useMutation({
    mutationFn: async (item: UnifiedTask) => {
      if (item.source === "liame") await fDel({ data: { id: item.id } });
      else await fOrfeoDel({ data: { taskId: item.id } });
    },
    onSuccess: () => { setConfirmDeleteKey(null); refresh(); toast.success(fr ? "Tâche supprimée" : "Task deleted"); },
    onError: (e) => toast.error((e as Error).message),
  });
  const batchDone = useMutation({
    mutationFn: async (items: UnifiedTask[]) => {
      for (const item of items) {
        if (item.source === "liame") await fDone({ data: { id: item.id, done: !showDone } });
        else await fOrfeoDone({ data: { taskId: item.id, done: !showDone } });
      }
      return items;
    },
    onSuccess: (items) => {
      setSelectedKeys(new Set());
      setSelectMode(false);
      refresh();
      toast.success(fr ? `${items.length} tâche(s) mise(s) à jour` : `${items.length} task(s) updated`);
      if (!showDone && items.length > 0) {
        setBatchEditTasks(items.map((item) => ({ ...item, done: true })));
        setBatchEditOpen(true);
      }
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const batchDelete = useMutation({
    mutationFn: async (items: UnifiedTask[]) => {
      let removed = 0;
      for (const item of items) {
        if (!item.canDelete) continue;
        if (item.source === "liame") await fDel({ data: { id: item.id } });
        else await fOrfeoDel({ data: { taskId: item.id } });
        removed += 1;
      }
      return removed;
    },
    onSuccess: (count) => {
      setSelectedKeys(new Set());
      refresh();
      toast.success(fr ? `${count} tâche(s) supprimée(s)` : `${count} task(s) deleted`);
    },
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
  const contactOrfeoTasks = contactId && contactOrfeo?.linked ? (contactOrfeo.tasks ?? []) : [];
  const contactOrfeoTodo = contactOrfeoTasks.filter((t) => !t.done);
  const contactOrfeoDone = contactOrfeoTasks.filter((t) => t.done);
  const contactOrfeoShown = (showDone ? contactOrfeoDone : contactOrfeoTodo).filter(
    (t) => !q || `${t.title} ${t.assigned ?? ""} ${t.by ?? ""}`.toLowerCase().includes(q),
  );
  const showLiame = source !== "orfeo";
  const todoTotal = (showLiame ? todo.length : 0) + (orfeoConnected && source !== "liame" ? (orfeoData?.todoCount ?? 0) : 0) + contactOrfeoTodo.length;
  const doneTotal = (showLiame ? finished.length : 0) + (orfeoConnected && source !== "liame" ? (orfeoData?.doneCount ?? 0) : 0) + contactOrfeoDone.length;

  const unified = useMemo<UnifiedTask[]>(() => {
    const out: UnifiedTask[] = [];
    if (showLiame) {
      for (const t of liameShown) {
        out.push({
          key: `liame:${t.id}`, source: "liame", id: t.id, title: t.subject, notes: t.notes, done: t.done,
          dueDate: t.due_at ? t.due_at.slice(0, 10) : null, assignedName: t.to, assignedId: t.assigned_to,
          createdBy: t.by, canReassign: t.user_id === meId, canDelete: t.canDelete ?? t.user_id === meId,
          structureName: t.structureName ?? t.contact ?? null, contactName: t.contactName ?? null,
          contactId: t.contact_id ?? null, contactEmail: t.contactEmail ?? null,
        });
      }
    }
    for (const t of orfeoShown) {
      out.push({
        key: `orfeo:${t.id}`, source: "orfeo", id: t.id, title: t.title, done: t.done,
        dueDate: t.due_date ? String(t.due_date).slice(0, 10) : null, assignedName: t.assigned,
        createdBy: t.by, canDelete: true, targetType: t.targetType, orfeoObjectId: t.objectId,
        structureName: t.structureName ?? (t.targetType === "structure" ? t.entityName : null),
        contactName: t.contactName ?? (t.targetType === "contact" ? t.entityName : null),
        contactId: t.contactId ?? null, contactEmail: t.contactEmail ?? null,
      });
    }
    for (const t of contactOrfeoShown) {
      out.push({
        key: `orfeo:${t.id}`, source: "orfeo", id: t.id, title: t.title, done: t.done,
        dueDate: t.due_date ? String(t.due_date).slice(0, 10) : null, assignedName: t.assigned,
        createdBy: t.by, canDelete: true,
        ...(t.targetType === "structure" || t.targetType === "contact" ? { targetType: t.targetType } : {}),
        structureName: null, contactName: null,
        contactId: contactId ?? null, contactEmail: null,
      });
    }
    return out;
  }, [showLiame, liameShown, orfeoShown, contactOrfeoShown, contactId, meId]);

  const grouped = useMemo(() => {
    const map: Record<TaskBucket, UnifiedTask[]> = { overdue: [], today: [], week: [], later: [], none: [] };
    for (const item of unified) map[classifyTaskDueDate(item.dueDate)].push(item);
    return map;
  }, [unified]);

  const selectedTasks = useMemo(() => unified.filter((t) => selectedKeys.has(t.key)), [unified, selectedKeys]);
  const toggleSelect = (k: string) => setSelectedKeys((prev) => {
    const next = new Set(prev);
    if (next.has(k)) next.delete(k); else next.add(k);
    return next;
  });
  const toggleBucketSelect = (items: UnifiedTask[]) => {
    const keys = items.map((i) => i.key);
    const allPicked = keys.length > 0 && keys.every((k) => selectedKeys.has(k));
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const k of keys) { if (allPicked) next.delete(k); else next.add(k); }
      return next;
    });
  };
  const bucketTitle = (b: TaskBucket) =>
    b === "overdue" ? (fr ? "En retard" : "Overdue")
    : b === "today" ? (fr ? "Aujourd'hui" : "Today")
    : b === "week" ? (fr ? "Cette semaine" : "This week")
    : b === "later" ? (fr ? "Plus tard" : "Later")
    : (fr ? "Sans échéance" : "No due date");

  const renderRow = (item: UnifiedTask) => {
    const isLate = !item.done && classifyTaskDueDate(item.dueDate) === "overdue";
    if (item.source === "liame" && edit?.id === item.id) {
      return (
        <div key={item.key} className="space-y-2 border-t border-border bg-surface/60 p-3">
          <Input value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} aria-label={fr ? "Titre" : "Title"} />
          <Input value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} placeholder={fr ? "Détails" : "Details"} />
          <div className="flex flex-wrap gap-2">
            <Input type="date" className="w-40" value={edit.dueAt} onChange={(e) => setEdit({ ...edit, dueAt: e.target.value })} />
            <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={edit.assignedTo} disabled={!item.canReassign} onChange={(e) => setEdit({ ...edit, assignedTo: e.target.value })}>
              {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <Button size="sm" disabled={!edit.subject.trim() || save.isPending} onClick={() => save.mutate()}>{fr ? "Enregistrer" : "Save"}</Button>
            <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>{fr ? "Annuler" : "Cancel"}</Button>
          </div>
        </div>
      );
    }
    if (item.source === "orfeo" && editOrfeo?.taskId === item.id) {
      return (
        <div key={item.key} className="flex flex-wrap gap-2 border-t border-border bg-surface/60 p-3">
          <Input className="min-w-[180px] flex-1" value={editOrfeo.title} onChange={(e) => setEditOrfeo({ ...editOrfeo, title: e.target.value })} aria-label={fr ? "Titre" : "Title"} />
          <Input type="date" className="w-40" value={editOrfeo.due} onChange={(e) => setEditOrfeo({ ...editOrfeo, due: e.target.value })} />
          <Button size="sm" disabled={!editOrfeo.title.trim() || orfeoSave.isPending} onClick={() => orfeoSave.mutate()}>{fr ? "Enregistrer" : "Save"}</Button>
          <Button size="sm" variant="ghost" onClick={() => setEditOrfeo(null)}>{fr ? "Annuler" : "Cancel"}</Button>
        </div>
      );
    }

    const checked = selectedKeys.has(item.key);
    const assoc = [item.structureName, item.contactName].filter(Boolean).join(" › ");
    const assocLink = !assoc ? "—" : item.contactId ? (
      <Link to="/contact/$id" params={{ id: item.contactId }} className="hover:text-primary hover:underline">
        {assoc}
      </Link>
    ) : item.orfeoObjectId && item.targetType ? (
      <button
        type="button"
        onClick={() => setOrfeoCard({ objectId: item.orfeoObjectId!, kind: item.targetType! })}
        className="max-w-full truncate text-left hover:text-primary hover:underline"
        title={fr ? "Ouvrir la fiche Orfeo" : "Open Orfeo record"}
      >
        {assoc}
      </button>
    ) : assoc;
    return (
      <div
        key={item.key}
        className={`group grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 border-t border-border px-4 py-2.5 text-sm transition-colors hover:bg-surface/70 md:grid-cols-[minmax(220px,1.5fr)_minmax(180px,1.1fr)_92px_130px_auto] ${checked ? "bg-primary/5" : ""}`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {selectMode ? (
            <Checkbox checked={checked} onCheckedChange={() => toggleSelect(item.key)} aria-label={item.title} />
          ) : (
            <button
              type="button"
              aria-label={item.done ? (fr ? "Rouvrir la tâche" : "Reopen task") : (fr ? "Terminer la tâche" : "Complete task")}
              disabled={done.isPending || orfeoDone.isPending}
              onClick={() => item.source === "liame" ? done.mutate({ id: item.id, done: !item.done }) : orfeoDone.mutate({ taskId: item.id, done: !item.done })}
              className="shrink-0 text-muted-foreground transition-colors hover:text-primary"
            >
              {item.done ? <CheckCircle2 className="h-4 w-4 text-primary" /> : <Circle className="h-4 w-4" />}
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className={`truncate ${item.done ? "text-muted-foreground line-through" : "font-medium text-foreground"}`} title={item.title}>
              {item.title}
            </p>
            {assoc && <p className="truncate text-xs text-muted-foreground md:hidden">{assocLink}</p>}
          </div>
        </div>

        <div className="hidden min-w-0 truncate text-muted-foreground md:block" title={assoc}>
          {assocLink}
        </div>

        <div className="hidden items-center md:flex" title={item.assignedName ?? ""}>
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-secondary text-xs font-medium text-secondary-foreground">
            {initialsOf(item.assignedName)}
          </span>
        </div>

        <div className={`text-xs md:text-sm ${isLate ? "font-medium text-destructive" : "text-muted-foreground"}`}>
          {formatTaskDueLabel(item.dueDate, fr)}
        </div>

        <div className="col-span-2 flex items-center justify-end gap-1 md:col-span-1">
          {confirmDeleteKey === item.key ? (
            <div className="flex items-center gap-1">
              <Button size="sm" variant="destructive" className="h-7 px-2 text-xs" disabled={delTask.isPending} onClick={() => delTask.mutate(item)}>
                {fr ? "Supprimer" : "Delete"}
              </Button>
              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={fr ? "Annuler" : "Cancel"} onClick={() => setConfirmDeleteKey(null)}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                aria-label={fr ? "Modifier" : "Edit"}
                onClick={() => item.source === "liame"
                  ? setEdit({ id: item.id, subject: item.title, notes: item.notes ?? "", dueAt: item.dueDate ?? "", assignedTo: item.assignedId ?? meId })
                  : setEditOrfeo({ taskId: item.id, title: item.title, due: item.dueDate ?? "" })}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              {item.canDelete && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                  aria-label={fr ? "Supprimer la tâche" : "Delete task"}
                  onClick={() => setConfirmDeleteKey(item.key)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold tracking-tight">{title ?? (fr ? "Tâches" : "Tasks")}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={selectMode ? "secondary" : "ghost"}
            onClick={() => { setSelectMode((v) => !v); if (selectMode) setSelectedKeys(new Set()); }}
          >
            <CheckSquare className="mr-1.5 h-4 w-4" />
            {selectMode ? (fr ? "Quitter la sélection" : "Done selecting") : (fr ? "Sélectionner" : "Select")}
          </Button>
          <Button size="sm" onClick={() => setShowAdd((v) => !v)}>
            <Plus className="mr-1.5 h-4 w-4" />
            {fr ? "Ajouter une tâche" : "Add task"}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {orfeoConnected && source !== "liame" && (
          <select
            aria-label={fr ? "Responsable Orfeo" : "Orfeo assignee"}
            className="h-9 rounded-md border border-input bg-card px-3 text-sm"
            value={orfeoAssignee}
            onChange={(e) => { setOrfeoAssignee(e.target.value); setOrfeoLimit(150); }}
          >
            <option value="me">
              {orfeoData?.matchedOrfeoUser
                ? (fr ? `Mes tâches (${orfeoData.matchedOrfeoUser.name})` : `My tasks (${orfeoData.matchedOrfeoUser.name})`)
                : (fr ? "Mes tâches" : "My tasks")}
            </option>
            <option value="all">{fr ? "Toute l'équipe Orfeo" : "Whole Orfeo team"}</option>
            {(orfeoData?.assignees ?? []).map((a) => <option key={a.pk} value={a.pk}>{a.name}</option>)}
          </select>
        )}
        <div className="relative min-w-[200px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="h-9 bg-card pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={fr ? "Rechercher une tâche, structure ou contact…" : "Search tasks…"}
          />
        </div>
        {orfeoConnected && (
          <div className="flex rounded-md border border-border bg-card p-0.5">
            {(["all", "liame", "orfeo"] as const).map((s) => (
              <Button key={s} size="sm" variant={source === s ? "secondary" : "ghost"} className="h-7 px-2 text-xs" onClick={() => setSource(s)}>
                {s === "all" ? (fr ? "Toutes" : "All") : s === "liame" ? "Liame" : "Orfeo"}
              </Button>
            ))}
          </div>
        )}
        <div className="flex rounded-md border border-border bg-card p-0.5">
          <Button size="sm" variant={showDone ? "ghost" : "secondary"} className="h-7 px-2.5 text-xs" onClick={() => setShowDone(false)}>
            {fr ? "À faire" : "To do"} ({todoTotal})
          </Button>
          <Button size="sm" variant={showDone ? "secondary" : "ghost"} className="h-7 px-2.5 text-xs" onClick={() => setShowDone(true)}>
            {fr ? "Effectuées" : "Done"} ({doneTotal})
          </Button>
        </div>
        {orfeoConnected && (
          <Button size="sm" variant="outline" disabled={orfeoSyncM.isPending} onClick={() => orfeoSyncM.mutate()}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${orfeoSyncM.isPending ? "animate-spin" : ""}`} />
            {fr ? "Synchro" : "Sync"}
          </Button>
        )}
      </div>

      {showAdd && (
        <Card>
          <CardContent className="pt-4">
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
              <Input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder={fr ? "Nouvelle tâche…" : "New task…"} />
              <Input type="date" value={f.dueAt} onChange={(e) => setF({ ...f, dueAt: e.target.value })} className="sm:w-40" aria-label={fr ? "Échéance" : "Due date"} />
              <select aria-label={fr ? "Attribuer à" : "Assign to"} className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={f.assignedTo || meId} onChange={(e) => setF({ ...f, assignedTo: e.target.value })}>
                {team.map((m) => <option key={m.id} value={m.id}>{m.me ? (fr ? `Moi (${m.name})` : `Me (${m.name})`) : m.name}</option>)}
              </select>
              <Button disabled={!f.subject.trim() || !meId || add.isPending} onClick={() => add.mutate()}>{fr ? "Ajouter" : "Add"}</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {selectMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
          <span className="font-medium">
            {selectedTasks.length === 0
              ? (fr ? "Cochez des tâches pour les traiter en lot (envoi d'email séparé par contact, terminaison ou suppression)." : "Check tasks to process in batch.")
              : (fr ? `${selectedTasks.length} tâche${selectedTasks.length > 1 ? "s" : ""} sélectionnée${selectedTasks.length > 1 ? "s" : ""}` : `${selectedTasks.length} selected`)}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={selectedTasks.length === 0} onClick={() => setBatchEmailOpen(true)}>
              <Mail className="mr-1.5 h-4 w-4" />
              {fr ? "Envoyer un email par lot" : "Batch email"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={selectedTasks.length === 0}
              onClick={() => { setBatchEditTasks(selectedTasks); setBatchEditOpen(true); }}
            >
              <Pencil className="mr-1.5 h-4 w-4" />
              {fr ? "Modifier en lot" : "Batch edit"}
            </Button>
            <Button size="sm" variant="outline" disabled={selectedTasks.length === 0 || batchDone.isPending} onClick={() => batchDone.mutate(selectedTasks)}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              {showDone ? (fr ? "Rouvrir" : "Reopen") : (fr ? "Marquer effectuées" : "Mark done")}
            </Button>
            <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" disabled={selectedTasks.length === 0 || batchDelete.isPending} onClick={() => batchDelete.mutate(selectedTasks)}>
              <Trash2 className="mr-1.5 h-4 w-4" />
              {fr ? "Supprimer" : "Delete"}
            </Button>
          </div>
        </div>
      )}

      {showDone ? (
        <Card>
          {unified.length === 0 ? (
            <CardContent className="py-6 text-center text-sm text-muted-foreground">{fr ? "Aucune tâche effectuée." : "No completed tasks."}</CardContent>
          ) : (
            <div>
              <div className="hidden grid-cols-[minmax(220px,1.5fr)_minmax(180px,1.1fr)_92px_130px_auto] gap-x-3 px-4 py-2 text-xs font-medium text-muted-foreground md:grid">
                <span>{fr ? "Tâche" : "Task"}</span>
                <span>{fr ? "Élément associé" : "Related item"}</span>
                <span>{fr ? "Assignée à" : "Assigned"}</span>
                <span>{fr ? "Échéance" : "Due"}</span>
                <span className="w-16" />
              </div>
              {unified.map(renderRow)}
            </div>
          )}
        </Card>
      ) : (
        <div className="space-y-3">
          {BUCKETS.filter((b) => b !== "none" || grouped.none.length > 0).map((b) => {
            const items = grouped[b];
            const isCollapsed = collapsed[b];
            const visible = items.slice(0, bucketLimits[b]);
            const allPicked = visible.length > 0 && visible.every((i) => selectedKeys.has(i.key));
            return (
              <Card key={b} className="overflow-hidden" style={{ boxShadow: "var(--shadow-card)" }}>
                <div className="flex items-center justify-between px-4 py-3">
                  <button
                    type="button"
                    className="flex items-center gap-2 text-left text-sm font-semibold"
                    onClick={() => setCollapsed((c) => ({ ...c, [b]: !c[b] }))}
                  >
                    {isCollapsed ? <ChevronRight className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                    <span>{bucketTitle(b)}</span>
                    <Badge variant="secondary" className="h-5 rounded-md px-1.5 text-xs font-medium">{items.length}</Badge>
                  </button>
                  {selectMode && items.length > 0 && (
                    <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => toggleBucketSelect(visible)}>
                      {allPicked ? (fr ? "Tout désélectionner" : "Unselect all") : (fr ? "Sélectionner le groupe" : "Select group")}
                    </Button>
                  )}
                </div>
                {!isCollapsed && items.length > 0 && (
                  <div>
                    <div className="hidden grid-cols-[minmax(220px,1.5fr)_minmax(180px,1.1fr)_92px_130px_auto] gap-x-3 px-4 pb-2 text-xs font-medium text-muted-foreground md:grid">
                      <span>{fr ? "Tâche" : "Task"}</span>
                      <span>{fr ? "Élément associé" : "Related item"}</span>
                      <span>{fr ? "Assignée à" : "Assigned"}</span>
                      <span>{fr ? "Échéance" : "Due"}</span>
                      <span className="w-16" />
                    </div>
                    {visible.map(renderRow)}
                    {items.length > visible.length && (
                      <div className="border-t border-border px-4 py-2">
                        <Button
                          size="sm"
                          variant="link"
                          className="h-auto p-0 text-xs font-medium text-primary"
                          onClick={() => setBucketLimits((l) => ({ ...l, [b]: l[b] + 15 }))}
                        >
                          {fr ? `Afficher plus (${items.length - visible.length} restante${items.length - visible.length > 1 ? "s" : ""})` : `Show more (${items.length - visible.length} more)`}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
          {orfeoConnected && source !== "liame" && orfeoData?.hasMore && (
            <Button size="sm" variant="outline" className="w-full" onClick={() => setOrfeoLimit((n) => Math.min(300, n + 100))}>
              {fr ? `Charger plus de tâches Orfeo (${orfeoShown.length} / ${orfeoData.total})` : `Load more Orfeo tasks (${orfeoShown.length} / ${orfeoData.total})`}
            </Button>
          )}
        </div>
      )}

      <TaskBatchEmailDialog
        fr={fr}
        open={batchEmailOpen}
        onOpenChange={setBatchEmailOpen}
        tasks={selectedTasks}
        onSent={(completedRefs) => {
          setSelectedKeys(new Set());
          setSelectMode(false);
          const completedTasks = completedTasksForBatchEdit(selectedTasks, completedRefs);
          if (completedTasks.length > 0) {
            setBatchEditTasks(completedTasks);
            setBatchEditOpen(true);
          }
        }}
      />
      <OrfeoEntityDialog fr={fr} target={orfeoCard} onClose={() => setOrfeoCard(null)} />
      <TaskBatchEditDialog
        fr={fr}
        open={batchEditOpen}
        onOpenChange={setBatchEditOpen}
        tasks={batchEditTasks}
        fallbackAssigneeId={meId}
        onSaved={() => { setSelectedKeys(new Set()); setSelectMode(false); refresh(); }}
      />
    </section>
  );
}
