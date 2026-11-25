import { creationPayload, DEFAULT_ORFEO_SCHEMAS, type OrfeoField, writableFields } from './orfeo-create-rules';
import { callConnection, shortReason } from './integrations.functions';

const RESOURCES = ['person', 'structure', 'structureperson', 'entitycontactinfo'] as const;
const schemaCache = new Map<string, { at: number; schemas: Record<string, OrfeoField[]> }>();
const SCHEMA_TTL_MS = 60 * 60 * 1000;

export async function loadOrfeoCreationSchemas(conn: any): Promise<{ schemas: Record<string, OrfeoField[]>; warnings: string[]; throttled: boolean }> {
  const cached = schemaCache.get(conn.id);
  if (cached && Date.now() - cached.at < SCHEMA_TTL_MS) return { schemas: cached.schemas, warnings: [], throttled: false };
  const origin = new URL(conn.base_url).origin;
  const schemas: Record<string, OrfeoField[]> = {};
  const warnings: string[] = [];
  let throttled = false;
  let allLive = true;
  await Promise.all(RESOURCES.map(async resource => {
    try {
      const res = await callConnection(conn, `${origin}/api/${resource}/`, 'token', undefined, { method: 'OPTIONS', maxRetries: 0, timeoutMs: 4500 });
      if (res.ok) {
        const parsed = writableFields(JSON.parse(res.text));
        if (parsed.length) { schemas[resource] = parsed; return; }
      }
      if (res.status === 429) {
        throttled = true; allLive = false;
        schemas[resource] = cached?.schemas[resource] ?? DEFAULT_ORFEO_SCHEMAS[resource] ?? [];
        return;
      }
      allLive = false;
      if (res.status === 401 || res.status === 403) {
        schemas[resource] = [];
        warnings.push(`${resource} : accès refusé par Orfeo (${res.status})`);
      } else {
        schemas[resource] = cached?.schemas[resource] ?? DEFAULT_ORFEO_SCHEMAS[resource] ?? [];
      }
    } catch {
      throttled = true; allLive = false;
      schemas[resource] = cached?.schemas[resource] ?? DEFAULT_ORFEO_SCHEMAS[resource] ?? [];
    }
  }));
  if (allLive) schemaCache.set(conn.id, { at: Date.now(), schemas });
  return { schemas, warnings, throttled };
}

export async function createCrmOrfeo(db: any, userId: string, input: any) {
  const { error: insertError } = await db.from('crm_creation_requests').upsert({ id: input.requestId, user_id: userId, payload: input }, { onConflict: 'id', ignoreDuplicates: true });
  if (insertError) throw new Error(insertError.message);
  const { data: job, error: readError } = await db.from('crm_creation_requests').select('*').eq('id', input.requestId).eq('user_id', userId).single();
  if (readError) throw new Error(readError.message);
  if (job.status === 'complete') return { ...job.progress, complete: true, error: null };
  if (job.status === 'running' || job.status === 'uncertain') throw new Error('Création déjà engagée. Vérifiez Orfeo et relancez une synchronisation avant de recréer cet élément.');
  const { data: lock } = await db.from('crm_creation_requests').update({ status: 'running', updated_at: new Date().toISOString() })
    .eq('id', job.id).eq('user_id', userId).in('status', ['pending', 'partial']).select('id').maybeSingle();
  if (!lock) throw new Error('Cette création est déjà en cours.');
  const data = job.payload;
  const progress = { ...job.progress };
  let uncertain = false;
  const checkpoint = async () => {
    const { error } = await db.from('crm_creation_requests').update({ progress, updated_at: new Date().toISOString() }).eq('id', job.id).eq('user_id', userId);
    if (error) { uncertain = true; throw new Error('Créé dans Orfeo, mais la progression n’a pas été enregistrée. Ne recréez pas cet élément ; synchronisez Orfeo.'); }
  };
  try {
    const { data: conn, error: connError } = await db.from('api_connections').select('*').eq('user_id', userId).eq('provider', 'orfeo').order('created_at').limit(1).maybeSingle();
    if (connError) throw new Error(connError.message);
    if (data.sync && !conn) throw new Error('Aucune connexion Orfeo.');
    if (data.mode !== 'structure') {
      const { data: duplicate, error } = await db.from('contacts').select('id').eq('user_id', userId).eq('email', data.email.trim().toLowerCase()).maybeSingle();
      if (error) throw new Error(error.message);
      if (duplicate && duplicate.id !== progress.contactId) throw new Error('Cette adresse existe déjà dans le CRM. Ouvrez sa fiche plutôt que de créer un doublon.');
    }
    const { schemas } = data.sync ? await loadOrfeoCreationSchemas(conn) : { schemas: {} as Record<string, OrfeoField[]> };
    // Validate all user-provided field sets before creating the first upstream row.
    if (data.sync) {
      if (data.mode !== 'contact') creationPayload(schemas['structure'] ?? [], data.structure);
      if (data.mode !== 'structure') {
        creationPayload(schemas['person'] ?? [], data.person);
        const editableLink = (schemas['structureperson'] ?? []).filter(f => !['person', 'structure'].includes(f.key));
        creationPayload(editableLink, data.link);
        if (data.photo && !(schemas['person'] ?? []).some(f => f.key === 'photo')) throw new Error('La photo ne peut pas être envoyée à Orfeo avec cette connexion.');
      }
    }
    const mirror = async (resource: string, item: any) => {
      const { error } = await db.from('orfeo_records').upsert({ user_id: userId, connection_id: conn.id, resource, external_id: String(item.pk),
        label: String(item.name || [item.first_name, item.last_name].filter(Boolean).join(' ') || item.value || item.pk), data: item, synced_at: new Date().toISOString() }, { onConflict: 'user_id,resource,external_id' });
      if (error) throw new Error('Créé dans Orfeo ; synchronisez pour récupérer la copie Liame.');
    };
    const post = async (resource: string, values: Record<string, unknown>, step: string) => {
      if (progress[step]) { await mirror(resource, progress[step]); return progress[step]; }
      const fields = schemas[resource] ?? [];
      if (!fields.length) throw new Error(`Orfeo ne permet pas la création : ${resource}`);
      const body = creationPayload(fields, values);
      // Pace sequential writes so Orfeo's rate limiter is not tripped by the burst.
      await new Promise(r => setTimeout(r, 700));
      let res;
      try { res = await callConnection(conn, `${new URL(conn.base_url).origin}/api/${resource}/`, 'token', undefined, { method: 'POST', body, maxRetries: 6, timeoutMs: 15000 }); }
      catch { uncertain = true; throw new Error('Réponse Orfeo interrompue. Vérifiez si l’élément existe avant toute nouvelle création.'); }
      if (!res.ok) {
        if (res.status === 429) throw new Error('Orfeo ralentit temporairement les requêtes. Patientez quelques secondes puis réessayez.');
        if (res.status >= 500) uncertain = true;
        throw new Error(`Orfeo a refusé ${resource} (${res.status}) : ${shortReason(res.status, res.text)}`);
      }
      let item;
      try { item = JSON.parse(res.text); } catch { uncertain = true; throw new Error('Réponse Orfeo illisible après création ; synchronisez avant de réessayer.'); }
      if (item.pk == null) { uncertain = true; throw new Error('Orfeo n’a pas retourné l’identifiant ; synchronisez avant de réessayer.'); }
      progress[step] = item;
      await checkpoint();
      await mirror(resource, item);
      return item;
    };
    let structure: any = null;
    if (data.structureId) {
      const { data: rec, error } = await db.from('orfeo_records').select('data').eq('id', data.structureId).eq('user_id', userId).eq('resource', 'structure').maybeSingle();
      if (error || !rec) throw new Error('Structure introuvable.');
      structure = rec.data;
    }
    if (data.mode !== 'contact') {
      if (!String(data.structure.name ?? '').trim()) throw new Error('Le nom de la structure est obligatoire.');
      structure = data.sync ? await post('structure', data.structure, 'structure') : data.structure;
      if (!progress.companyId) {
        const companyId = crypto.randomUUID();
        progress.companyId = companyId;
        await checkpoint();
      }
      const { error } = await db.from('companies').upsert({ id: progress.companyId, user_id: userId, name: String(structure.name), notes: JSON.stringify(structure) }, { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }
    if (data.mode !== 'structure') {
      const email = String(data.email).trim().toLowerCase();
      const { data: existing, error: existingError } = await db.from('contacts').select('id').eq('user_id', userId).eq('email', email).maybeSingle();
      if (existingError) throw new Error(existingError.message);
      if (existing && existing.id !== progress.contactId) throw new Error('Cette adresse existe déjà dans le CRM. Ouvrez sa fiche plutôt que de créer un doublon.');
      const person = data.sync ? await post('person', data.person, 'person') : data.person;
      let link: any = null;
      if (data.sync && structure?.pk) link = await post('structureperson', { ...data.link, person: person.pk, structure: structure.pk }, 'link');
      const target = link ? { structure_contact: link.pk } : { entity: person.pk };
      if (data.sync) {
        await post('entitycontactinfo', { type: 'mail', value: email, ...target, ...(data.emailNotes ? { notes: data.emailNotes } : {}) }, 'email');
        if (data.phone) await post('entitycontactinfo', { type: 'phone', value: data.phone, ...target, ...(data.phoneNotes ? { notes: data.phoneNotes } : {}) }, 'phone');
        if (data.photo && !progress.photoDone) {
          const { decryptSecret } = await import('./mailboxCrypto.server');
          const bytes = Uint8Array.from(atob(data.photo.base64), c => c.charCodeAt(0));
          const form = new FormData();
          form.append('photo', new Blob([bytes], { type: data.photo.type }), data.photo.name);
          const photoHeaders = { Authorization: `Token ${decryptSecret(conn.secret_ciphertext)}`, Accept: 'application/json' };
          let r = await fetch(`${new URL(conn.base_url).origin}/api/person/${person.pk}/`, { method: 'PATCH', headers: photoHeaders, body: form });
          for (let a = 0; r.status === 429 && a < 6; a++) {
            const ra = Number(r.headers.get('retry-after'));
            await new Promise(res => setTimeout(res, Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 + 300 : 1500 * (a + 1), 15000)));
            r = await fetch(`${new URL(conn.base_url).origin}/api/person/${person.pk}/`, { method: 'PATCH', headers: photoHeaders, body: form });
          }
          if (!r.ok) throw new Error(`Photo refusée par Orfeo (${r.status}). Le contact a été créé ; réessayez la synchronisation.`);
          const updated = await r.json() as any;
          progress.person = updated; progress.photoDone = true; await checkpoint(); await mirror('person', updated);
        }
      }
      if (!progress.contactId) { progress.contactId = crypto.randomUUID(); await checkpoint(); }
      const address = structure ?? person;
      const flatten = (obj: Record<string, unknown>, prefix: string): Record<string, string> => Object.fromEntries(Object.entries(obj)
        .filter(([key, value]) => !['pk', 'created_by', 'updated_by', 'photo'].includes(key) && value != null && value !== '')
        .map(([key, value]) => [`${prefix}_${key}`, typeof value === 'object' ? JSON.stringify(value) : String(value)]));
      const custom_fields = { ...data.customFields, ...flatten(person, 'personne'), ...flatten(structure ?? {}, 'structure'),
        structure: String(structure?.name ?? ''), fonction: String(data.link.title ?? ''),
        adresse: [address.address1, address.address2].filter(Boolean).join(', '), code_postal: String(address.zipcode ?? ''), ville: String(address.city ?? ''),
        orfeo_person_id: String(person.pk ?? ''), orfeo_structure_id: String(structure?.pk ?? ''),
        civilite: String(person.civility?.name || data.customFields?.civilite || ''), ...(data.photo ? { photo: `data:${data.photo.type};base64,${data.photo.base64}` } : {}) };
      const { error } = await db.from('contacts').upsert({ id: progress.contactId, user_id: userId, email, first_name: person.first_name || null,
        last_name: person.last_name || null, phone: data.phone || null, in_crm: true, tags: structure?.name ? [structure.name] : [], custom_fields,
        ...(progress.companyId ? { company_id: progress.companyId } : {}) }, { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }
    const { error } = await db.from('crm_creation_requests').update({ status: 'complete', progress, error: null }).eq('id', job.id).eq('user_id', userId);
    if (error) throw new Error(error.message);
    return { contactId: progress.contactId ?? null, companyId: progress.companyId ?? null, complete: true, hasProgress: true, error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Création impossible';
    await db.from('crm_creation_requests').update({ status: uncertain ? 'uncertain' : 'partial', progress, error: message }).eq('id', job.id).eq('user_id', userId);
    return { contactId: progress.contactId ?? null, companyId: progress.companyId ?? null, complete: false, hasProgress: uncertain || Object.keys(progress).length > 0, error: message };
  }
}