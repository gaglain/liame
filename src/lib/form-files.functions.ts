import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { FormField } from "./forms-shared";
import { FORM_FILE_MAX, formFilePrefix, parseFormFiles, validFormFilePath } from "./form-files";

/** An unguessable, write-only capability for one file on a published upload question. */
export const prepareFormFile = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => z.object({ slug: z.string().min(1).max(64), key: z.string().regex(/^[a-z0-9_]+$/).max(60), name: z.string().min(1).max(200), size: z.number().int().positive().max(FORM_FILE_MAX) }).parse(i))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: form } = await db.from("forms").select("id,user_id,fields,is_published").eq("slug", data.slug).maybeSingle();
    if (!form?.is_published || !(form.fields as unknown as FormField[]).some((f) => f.key === data.key && f.type === "file")) throw new Error("Dépôt indisponible pour cette question");
    const filename = data.name.replace(/[^a-zA-Z0-9_.-]/g, "_").replace(/\.{2,}/g, "_");
    const path = `${formFilePrefix(form.user_id, form.id, data.key)}${crypto.randomUUID()}/${filename}`;
    const { data: signed, error } = await db.storage.from("form-uploads").createSignedUploadUrl(path);
    if (error || !signed) throw new Error("Impossible de préparer le dépôt");
    return { path, token: signed.token };
  });

export const downloadFormFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ submissionId: z.string().uuid(), key: z.string().max(60), path: z.string().max(1000) }).parse(i))
  .handler(async ({ context, data }) => {
    const { data: row } = await context.supabase.from("form_submissions").select("form_id,answers").eq("id", data.submissionId).eq("user_id", context.userId).maybeSingle();
    if (!row) throw new Error("Réponse introuvable");
    const answers = row.answers as Record<string, string>;
    const file = parseFormFiles(answers[data.key] ?? "").find((f) => f.path === data.path);
    if (!file || !validFormFilePath(file.path, context.userId, row.form_id, data.key)) throw new Error("Fichier inaccessible");
    const { data: signed, error } = await context.supabase.storage.from("form-uploads").createSignedUrl(file.path, 60, { download: file.name });
    if (error || !signed) throw new Error("Téléchargement indisponible");
    return { url: signed.signedUrl };
  });