export type OrfeoField = {
  key: string; label: string; type: string; required: boolean; read_only?: boolean;
  max_length?: number; choices?: { value: string | number; display_name: string }[];
  child?: { type: string }; children?: Record<string, { read_only?: boolean }>; allow_null?: boolean;
};

export const DEFAULT_ORFEO_SCHEMAS: Record<string, OrfeoField[]> = {
  person: [
    { key: 'first_name', label: 'Prénom', type: 'string', required: false, max_length: 200 },
    { key: 'last_name', label: 'Nom', type: 'string', required: false, max_length: 200 },
    { key: 'address1', label: 'Adresse', type: 'string', required: false, max_length: 200 },
    { key: 'address2', label: 'Adresse (2)', type: 'string', required: false, max_length: 200 },
    { key: 'zipcode', label: 'Code postal', type: 'string', required: false, max_length: 40 },
    { key: 'city', label: 'Ville', type: 'string', required: false, max_length: 200 },
    { key: 'photo', label: 'Photo', type: 'image upload', required: false },
  ],
  structure: [
    { key: 'name', label: 'Nom', type: 'string', required: true, max_length: 200 },
    { key: 'address1', label: 'Adresse', type: 'string', required: false, max_length: 200 },
    { key: 'address2', label: 'Adresse (2)', type: 'string', required: false, max_length: 200 },
    { key: 'zipcode', label: 'Code postal', type: 'string', required: false, max_length: 40 },
    { key: 'city', label: 'Ville', type: 'string', required: false, max_length: 200 },
    { key: 'cedex', label: 'Cedex', type: 'string', required: false, max_length: 40 },
    { key: 'region', label: 'Région', type: 'field', required: false },
    { key: 'parent', label: 'Entité parente', type: 'field', required: false },
    { key: 'periods', label: 'Mois de programmation/clôture', type: 'list', required: false, child: { type: 'integer' } },
    { key: 'notes', label: 'Notes', type: 'string', required: false },
    { key: 'siret_number', label: 'SIRET', type: 'string', required: false, max_length: 40 },
    { key: 'ape_code', label: 'Code APE', type: 'string', required: false, max_length: 20 },
    { key: 'licence_number', label: 'Numéro de licence', type: 'string', required: false, max_length: 100 },
    { key: 'intracommunity_vat', label: 'TVA intracommunautaire', type: 'string', required: false, max_length: 40 },
    { key: 'fiscal_name', label: 'Raison sociale fiscale', type: 'string', required: false, max_length: 200 },
    { key: 'fiscal_address1', label: 'Adresse fiscale', type: 'string', required: false, max_length: 200 },
    { key: 'fiscal_address2', label: 'Adresse fiscale (2)', type: 'string', required: false, max_length: 200 },
    { key: 'fiscal_zipcode', label: 'Code postal fiscal', type: 'string', required: false, max_length: 40 },
    { key: 'fiscal_city', label: 'Ville fiscale', type: 'string', required: false, max_length: 200 },
    { key: 'fiscal_country', label: 'Pays fiscal', type: 'field', required: false },
    { key: 'signatory_name', label: 'Nom du signataire', type: 'string', required: false, max_length: 200 },
    { key: 'signatory_function', label: 'Fonction du signataire', type: 'string', required: false, max_length: 200 },
    { key: 'signatory_email', label: 'Email du signataire', type: 'email', required: false, max_length: 200 },
    { key: 'signatory_phone', label: 'Téléphone du signataire', type: 'string', required: false, max_length: 40 },
  ],
  structureperson: [
    { key: 'person', label: 'Personne', type: 'field', required: true },
    { key: 'structure', label: 'Structure', type: 'field', required: true },
    { key: 'title', label: 'Fonction', type: 'string', required: false, max_length: 200 },
    { key: 'is_favorite', label: 'Contact principal', type: 'boolean', required: false },
  ],
  entitycontactinfo: [
    { key: 'type', label: 'Type', type: 'string', required: true },
    { key: 'value', label: 'Valeur', type: 'string', required: true, max_length: 255 },
    { key: 'notes', label: 'Notes', type: 'string', required: false, max_length: 400 },
    { key: 'entity', label: 'Entité', type: 'field', required: false },
    { key: 'structure_contact', label: 'Contact structure', type: 'field', required: false },
    { key: 'no_emailing', label: 'Pas d’emailing', type: 'boolean', required: false },
  ],
};

export function writableFields(metadata: Record<string, any>): OrfeoField[] {
  const fields = metadata['actions']?.['POST'];
  if (!fields || typeof fields !== 'object') return [];
  return Object.entries(fields).filter(([key, value]) => {
    const field = value as OrfeoField;
    if (field.read_only || ['pk', 'id', 'created_by', 'updated_by', 'creation_date'].includes(key)) return false;
    if (field.type === 'nested object' && field.children?.['pk']?.read_only) return false;
    return true;
  }).map(([key, value]) => ({ ...(value as Omit<OrfeoField, 'key'>), key }));
}

export function creationPayload(fields: OrfeoField[], values: Record<string, unknown>) {
  const result: Record<string, any> = {};
  for (const field of fields) {
    const value = values[field.key];
    if (value === undefined || value === '' || value === null) {
      if (field.required) throw new Error(`${field.label || field.key} : valeur obligatoire`);
      continue;
    }
    if (field.type === 'integer' || field.type === 'float' || field.type === 'decimal' || field.type === 'field') {
      const n = Number(value);
      if (!Number.isFinite(n) || (['integer', 'field'].includes(field.type) && !Number.isInteger(n))) throw new Error(`${field.label} : nombre invalide`);
      result[field.key] = n;
    } else if (field.type === 'boolean') {
      if (typeof value !== 'boolean') throw new Error(`${field.label} : valeur invalide`);
      result[field.key] = value;
    } else {
      if (field.max_length && typeof value === 'string' && value.length > field.max_length) throw new Error(`${field.label} : texte trop long`);
      result[field.key] = value;
    }
    if (field.choices && !field.choices.some(c => String(c.value) === String(value))) throw new Error(`${field.label} : choix invalide`);
  }
  const allowed = new Set(fields.map(f => f.key));
  for (const key of Object.keys(values)) if (!allowed.has(key)) throw new Error(`Champ non modifiable dans Orfeo : ${key}`);
  return result;
}