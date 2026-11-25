export type OrfeoField = {
  key: string; label: string; type: string; required: boolean; read_only?: boolean;
  max_length?: number; choices?: { value: string | number; display_name: string }[];
  child?: { type: string }; children?: Record<string, { read_only?: boolean }>; allow_null?: boolean;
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