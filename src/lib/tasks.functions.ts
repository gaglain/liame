import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertApproved(supabase: any, userId: string) {
  const { data } = await supabase.rpc("is_approved", { _user_id: userId });
  if (!data) throw new Error("Compte non approuvé");
}

/** Approved team members a task can be assigned to. */
export const listTeamMembers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertApproved(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: profiles }, { data: approvals }, { data: admins }] = await Promise.all([
      supabaseAdmin.from("profiles").select("id, full_name, email"),
      supabaseAdmin.from("account_approvals").select("user_id").eq("status", "approved"),
      supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin"),
    ]);
    const ok = new Set([...(approvals ?? []).map((a) => a.user_id), ...(admins ?? []).map((a) => a.user_id)]);
    return (profiles ?? []).filter((p) => ok.has(p.id)).map((p) => ({ id: p.id, name: p.full_name || p.email || "?", me: p.id === context.userId }));
  });

export const createTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    subject: z.string().trim().min(1).max(160),
    notes: z.string().max(4000).optional(),
    dueAt: z.string().max(40).optional(),
    contactId: z.string().uuid().optional(),
    assignedTo: z.string().uuid(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await assertApproved(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: ok } = await supabaseAdmin.rpc("is_approved", { _user_id: data.assignedTo });
    if (!ok) throw new Error("Utilisateur inconnu");
    const { error } = await context.supabase.from("activities").insert({
      user_id: context.userId, type: "task", subject: data.subject, notes: data.notes || null,
      due_at: data.dueAt ? new Date(data.dueAt).toISOString() : null,
      contact_id: data.contactId ?? null, assigned_to: data.assignedTo,
    });
    if (error) throw new Error(error.message);
    if (data.assignedTo !== context.userId) {
      const { data: me } = await supabaseAdmin.from("profiles").select("full_name, email").eq("id", context.userId).maybeSingle();
      await supabaseAdmin.from("notifications").insert({
        user_id: data.assignedTo, kind: "task", title: `${me?.full_name || me?.email || "Un collègue"} vous a attribué une tâche`,
        body: data.subject, link: data.contactId ? `/contact/${data.contactId}` : "/crm",
      });
    }
    return { ok: true };
  });

/** Tasks created by me or assigned to me, optionally for one contact. */
export const listTasks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ contactId: z.string().uuid().optional(), mine: z.boolean().default(false) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let q = supabase.from("activities").select("id, subject, notes, due_at, done, contact_id, user_id, assigned_to, created_at").eq("type", "task");
    if (data.contactId) q = q.eq("contact_id", data.contactId);
    q = data.mine ? q.eq("assigned_to", userId) : q.or(`user_id.eq.${userId},assigned_to.eq.${userId}`);
    const { data: rows, error } = await q.order("done").order("due_at", { ascending: true, nullsFirst: false }).limit(300);
    if (error) throw new Error(error.message);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uids = [...new Set((rows ?? []).flatMap((r) => [r.user_id, r.assigned_to]).filter(Boolean) as string[])];
    const cids = [...new Set((rows ?? []).map((r) => r.contact_id).filter(Boolean) as string[])];
    const [{ data: ps }, { data: cs }] = await Promise.all([
      uids.length ? supabaseAdmin.from("profiles").select("id, full_name, email").in("id", uids) : Promise.resolve({ data: [] as any[] }),
      cids.length ? supabaseAdmin.from("contacts").select("id, email, first_name, last_name, custom_fields, tags").in("id", cids) : Promise.resolve({ data: [] as any[] }),
    ]);
    const pn = new Map((ps ?? []).map((p: any) => [p.id, p.full_name || p.email]));
    const cmap = new Map((cs ?? []).map((c: any) => [c.id, c]));
    return (rows ?? []).map((r) => {
      const c = r.contact_id ? cmap.get(r.contact_id) : null;
      const structureName = c ? ((c.custom_fields?.structure as string) || c.tags?.[0] || null) : null;
      const contactName = c ? ([c.first_name, c.last_name].filter(Boolean).join(" ").trim() || null) : null;
      return {
        ...r,
        by: pn.get(r.user_id) ?? "?",
        to: r.assigned_to ? pn.get(r.assigned_to) ?? "?" : null,
        contact: structureName || contactName || c?.email || null,
        structureName,
        contactName,
        contactEmail: (c?.email as string | null) ?? null,
        canEdit: true,
        canDelete: r.user_id === userId,
      };
    });
  });

export const setTaskDone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid(), done: z.boolean() }).parse(i))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("activities").update({ done: data.done }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("activities")
      .delete()
      .eq("id", data.id)
      .eq("type", "task")
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const updateTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    id: z.string().uuid(), subject: z.string().trim().min(1).max(160), notes: z.string().max(4000).optional(),
    dueAt: z.string().max(40).nullable(), assignedTo: z.string().uuid(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: cur } = await supabase.from("activities").select("user_id, assigned_to, subject, contact_id").eq("id", data.id).maybeSingle();
    if (!cur) throw new Error("Tâche introuvable");
    // Only the creator can reassign; the assignee can edit content.
    const assignedTo = cur.user_id === userId ? data.assignedTo : cur.assigned_to;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (assignedTo && assignedTo !== cur.assigned_to) {
      const { data: ok } = await supabaseAdmin.rpc("is_approved", { _user_id: assignedTo });
      if (!ok) throw new Error("Utilisateur inconnu");
    }
    const { error } = await supabase.from("activities").update({
      subject: data.subject, notes: data.notes ?? null,
      due_at: data.dueAt ? new Date(data.dueAt).toISOString() : null, assigned_to: assignedTo,
    }).eq("id", data.id);
    if (error) throw new Error(error.message);
    if (assignedTo && assignedTo !== cur.assigned_to && assignedTo !== userId) {
      await supabaseAdmin.from("notifications").insert({
        user_id: assignedTo, kind: "task", title: "Une tâche vous a été attribuée", body: data.subject,
        link: cur.contact_id ? `/contact/${cur.contact_id}` : "/crm",
      });
    }
    return { ok: true };
  });
