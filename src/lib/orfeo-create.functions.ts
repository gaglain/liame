import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { writableFields } from './orfeo-create-rules';
import { z } from 'zod';

export const createContactAndStructure = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    requestId: z.string().uuid(), mode: z.enum(['contact', 'structure', 'both']), sync: z.boolean(),
    person: z.record(z.string(), z.unknown()), structure: z.record(z.string(), z.unknown()), link: z.record(z.string(), z.unknown()),
    structureId: z.string().uuid().nullable(), email: z.string().trim(), phone: z.string().trim(),
    emailNotes: z.string().max(400), phoneNotes: z.string().max(400), customFields: z.record(z.string(), z.string()),
    photo: z.object({ name: z.string(), type: z.enum(['image/jpeg', 'image/png', 'image/webp']), base64: z.string() }).nullable(),
  }).superRefine((data, ctx) => {
    if (data.mode !== 'structure' && !z.string().email().safeParse(data.email).success) ctx.addIssue({ code: 'custom', message: 'Adresse email invalide', path: ['email'] });
  }).parse(input))
  .handler(async ({ context, data }) => {
    const { createCrmOrfeo } = await import('./orfeo-create.server');
    return createCrmOrfeo(context.supabase, context.userId, data);
  });

export const getOrfeoCreationFields = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase;
    const { data: connection, error } = await db.from('api_connections').select('id, base_url, contacts_path, auth_scheme, auth_header, secret_ciphertext')
      .eq('user_id', context.userId).eq('provider', 'orfeo').order('created_at').limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    const { data: customFields, error: customError } = await db.from('custom_fields').select('key, label, field_type').eq('user_id', context.userId);
    if (customError) throw new Error(customError.message);
    const records: { id: string; resource: string; external_id: string; label: string }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error: recordError } = await db.from('orfeo_records').select('id, resource, external_id, label')
        .eq('user_id', context.userId).in('resource', ['structure', 'civility', 'country', 'department', 'region', 'category', 'tag', 'structurecategory', 'structuretag'])
        .order('id').range(from, from + 999);
      if (recordError) throw new Error(recordError.message);
      records.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    if (!connection) return { connected: false, schemas: {}, warnings: [], customFields: customFields ?? [], records };
    const { callConnection } = await import('./integrations.functions');
    const schemas: Record<string, ReturnType<typeof writableFields>> = {};
    const warnings: string[] = [];
    await Promise.all(['person', 'structure', 'structureperson', 'entitycontactinfo'].map(async resource => {
      const r = await callConnection(connection, `${new URL(connection.base_url).origin}/api/${resource}/`, 'token', undefined, { method: 'OPTIONS' });
      try { schemas[resource] = r.ok ? writableFields(JSON.parse(r.text)) : []; }
      catch { schemas[resource] = []; }
      if (!schemas[resource]?.length) warnings.push(`${resource} : champs de création non accessibles (${r.status})`);
    }));
    return { connected: true, schemas, warnings, customFields: customFields ?? [], records };
  });