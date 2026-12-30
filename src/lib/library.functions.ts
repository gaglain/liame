import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const AttachmentSchema = z.object({
  name: z.string().min(1).max(200),
  path: z.string().min(1).max(400),
  size: z.number().int().nonnegative(),
  type: z.string().max(120).optional(),
  bucket: z.enum(["campaign-attachments", "email-media"]).optional(),
});

/** Projects, email templates and media assets (images / PDF) of the workspace. */
export const getLibrary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: projects }, { data: templates }, { data: media }, { data: folders }] = await Promise.all([
      supabase
        .from("projects")
        .select("id, name, color, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      supabase
        .from("email_templates")
        .select("id, project_id, name, subject, preheader, editor_mode, html_body, design, attachments, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(300),
      supabase
        .from("media_assets")
        .select("id, project_id, folder_id, name, bucket, path, mime_type, size_bytes, kind, public_url, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("media_folders")
        .select("id, name, created_at")
        .eq("user_id", userId)
        .order("name", { ascending: true }),
    ]);

    return {
      projects: projects ?? [],
      templates: templates ?? [],
      media: media ?? [],
      folders: folders ?? [],
    };
  });

export const createProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().trim().min(1).max(80),
        color: z.string().trim().max(20).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: inserted, error } = await context.supabase
      .from("projects")
      .insert({ user_id: context.userId, name: data.name, ...(data.color ? { color: data.color } : {}) })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: inserted.id };
  });

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("projects")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const saveTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().trim().min(1).max(120),
        subject: z.string().trim().max(200).default(""),
        preheader: z.string().trim().max(200).optional(),
        editorMode: z.enum(["classic", "visual"]).default("visual"),
        htmlBody: z.string().max(200000).default(""),
        design: z.array(z.record(z.string(), z.unknown())).max(200).default([]),
        attachments: z.array(AttachmentSchema).max(10).default([]),
        projectId: z.string().uuid().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("email_templates").insert({
      user_id: context.userId,
      project_id: data.projectId ?? null,
      name: data.name,
      subject: data.subject,
      preheader: data.preheader ?? null,
      editor_mode: data.editorMode,
      html_body: data.htmlBody,
      design: data.design as unknown as never,
      attachments: data.attachments as unknown as never,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("email_templates")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Registers a file already uploaded to storage and returns a long-lived signed URL. */
export const registerMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().trim().min(1).max(200),
        path: z.string().trim().min(1).max(400),
        mimeType: z.string().trim().max(120).optional(),
        sizeBytes: z.number().int().nonnegative().default(0),
        kind: z.enum(["image", "document", "file"]).default("file"),
        projectId: z.string().uuid().optional(),
        folderId: z.string().uuid().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    if (data.folderId) {
      const { data: folder, error: folderError } = await context.supabase
        .from("media_folders")
        .select("id")
        .eq("id", data.folderId)
        .eq("user_id", context.userId)
        .maybeSingle();
      if (folderError) throw new Error(folderError.message);
      if (!folder) throw new Error("Folder not found");
    }
    const { data: signed } = await context.supabase.storage
      .from("email-media")
      .createSignedUrl(data.path, 60 * 60 * 24 * 365 * 5);

    const { data: inserted, error } = await context.supabase
      .from("media_assets")
      .insert({
        user_id: context.userId,
        project_id: data.projectId ?? null,
        folder_id: data.folderId ?? null,
        name: data.name,
        bucket: "email-media",
        path: data.path,
        mime_type: data.mimeType ?? null,
        size_bytes: data.sizeBytes,
        kind: data.kind,
        public_url: signed?.signedUrl ?? null,
      })
      .select("id, public_url")
      .single();
    if (error) throw new Error(error.message);
    return { id: inserted.id, url: inserted.public_url };
  });

export const deleteMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: asset } = await context.supabase
      .from("media_assets")
      .select("path")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (asset?.path) await context.supabase.storage.from("email-media").remove([asset.path]);
    const { error } = await context.supabase
      .from("media_assets")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });


export const createMediaFolder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ name: z.string().trim().min(1).max(80) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: folder, error } = await context.supabase
      .from("media_folders")
      .insert({ user_id: context.userId, name: data.name })
      .select("id, name")
      .single();
    if (error) throw new Error(error.message);
    return folder;
  });

export const renameMediaFolder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(80) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: folder, error } = await context.supabase
      .from("media_folders")
      .update({ name: data.name })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!folder) throw new Error("Folder not found");
    return { ok: true };
  });

export const deleteMediaFolder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("media_folders")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const moveMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), folderId: z.string().uuid().nullable() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    if (data.folderId) {
      const { data: folder, error: folderError } = await context.supabase
        .from("media_folders")
        .select("id")
        .eq("id", data.folderId)
        .eq("user_id", context.userId)
        .maybeSingle();
      if (folderError) throw new Error(folderError.message);
      if (!folder) throw new Error("Folder not found");
    }
    const { data: asset, error } = await context.supabase
      .from("media_assets")
      .update({ folder_id: data.folderId })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!asset) throw new Error("Media not found");
    return { ok: true };
  });
