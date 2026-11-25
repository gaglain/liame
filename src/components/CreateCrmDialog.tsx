import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { Plus, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getOrfeoCreationFields, createContactAndStructure } from '@/lib/orfeo-create.functions';
import type { OrfeoField } from '@/lib/orfeo-create-rules';

const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
const localPerson: OrfeoField[] = ['first_name', 'last_name', 'address1', 'address2', 'zipcode', 'city'].map((key, i) => ({ key, label: ['Prénom', 'Nom', 'Adresse', 'Adresse (2)', 'Code postal', 'Ville'][i] ?? key, type: 'string', required: false }));
const localStructure: OrfeoField[] = [{ key: 'name', label: 'Nom', type: 'string', required: true }, ...localPerson.slice(2)];
type Values = Record<string, unknown>;

export function CreateCrmDialog({ fr }: { fr: boolean }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'contact' | 'structure' | 'both'>('contact');
  const [sync, setSync] = useState(true);
  const [person, setPerson] = useState<Values>({});
  const [structure, setStructure] = useState<Values>({});
  const [link, setLink] = useState<Values>({});
  const [structureId, setStructureId] = useState('');
  const [structureSearch, setStructureSearch] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [emailNotes, setEmailNotes] = useState('');
  const [phoneNotes, setPhoneNotes] = useState('');
  const [customFields, setCustomFields] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState<{ name: string; type: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string } | null>(null);
  const [requestId, setRequestId] = useState('');
  const [partial, setPartial] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const fetchFields = useServerFn(getOrfeoCreationFields);
  const create = useServerFn(createContactAndStructure);
  const qc = useQueryClient();
  const { data: config, isFetching, error } = useQuery({ queryKey: ['orfeo-creation-fields'], queryFn: () => fetchFields(), enabled: open, staleTime: 60000 });
  const connected = config?.connected ?? false;
  const schemas: Record<string, OrfeoField[]> = config?.schemas ?? {};
  const records = config?.records ?? [];
  const mutation = useMutation({
    mutationFn: () => create({ data: { requestId, mode, sync: sync && connected, person, structure, link, structureId: mode === 'contact' && structureId ? structureId : null,
      email, phone, emailNotes, phoneNotes, customFields, photo } }),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ['crm-contacts'] }); qc.invalidateQueries({ queryKey: ['crm'] }); qc.invalidateQueries({ queryKey: ['orfeo-creation-fields'] });
      setCreatedId(result.contactId ?? null);
      if (!result.complete) {
        if (result.hasProgress) setPartial(true);
        else { setPartial(false); setRequestId(crypto.randomUUID()); }
        toast.error(result.error ?? 'Synchronisation incomplète');
        return;
      }
      setPartial(false); toast.success(fr ? (sync && connected ? 'Création synchronisée avec Orfeo' : 'Création enregistrée dans Liame') : 'Saved successfully');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Error'),
  });
  const started = mutation.isPending || partial || mutation.data?.complete;
  const update = (setter: (v: Values) => void, values: Values, key: string, value: unknown) => setter({ ...values, [key]: value });
  function fields(items: OrfeoField[], values: Values, setter: (v: Values) => void, prefix: string) {
    return items.filter(f => !['person', 'structure', 'photo'].includes(f.key)).map(f => {
      const id = `${prefix}-${f.key}`;
      const resource = f.key === 'parent' ? 'structure' : f.key === 'fiscal_country' ? 'country' : f.key;
      const options = records.filter(r => r.resource === resource);
      let control;
      if (f.type === 'boolean') control = <input id={id} type="checkbox" checked={values[f.key] === true} onChange={e => update(setter, values, f.key, e.target.checked)} className="accent-primary" />;
      else if (f.choices || options.length) control = <select id={id} className={selectClass} required={f.required} value={String(values[f.key] ?? '')} onChange={e => update(setter, values, f.key, e.target.value)}><option value="">—</option>{f.choices ? f.choices.map(c => <option key={c.value} value={c.value}>{c.display_name}</option>) : options.map(r => <option key={r.id} value={r.external_id}>{r.label}</option>)}</select>;
      else if (f.key === 'periods') control = <div className="grid grid-cols-3 gap-2">{Array.from({ length: 12 }, (_, i) => i + 1).map(month => <label key={month} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" checked={Array.isArray(values[f.key]) && (values[f.key] as number[]).includes(month)} onChange={e => { const current = Array.isArray(values[f.key]) ? values[f.key] as number[] : []; update(setter, values, f.key, e.target.checked ? [...current, month] : current.filter(v => v !== month)); }} />{new Date(2026, month - 1, 1).toLocaleString(fr ? 'fr' : 'en', { month: 'short' })}</label>)}</div>;
      else if (f.type === 'nested object') control = <Input id={id} value={String((values[f.key] as { name?: string } | undefined)?.name ?? '')} onChange={e => update(setter, values, f.key, e.target.value ? { name: e.target.value } : '')} />;
      else if (f.key === 'notes' || (f.max_length ?? 0) > 1000) control = <Textarea id={id} maxLength={f.max_length} value={String(values[f.key] ?? '')} onChange={e => update(setter, values, f.key, e.target.value)} />;
      else control = <Input id={id} required={f.required} maxLength={f.max_length} type={['integer', 'decimal', 'float', 'field'].includes(f.type) ? 'number' : f.type === 'date' ? 'date' : f.type === 'datetime' ? 'datetime-local' : f.type === 'email' ? 'email' : 'text'} step="any" value={String(values[f.key] ?? '')} onChange={e => update(setter, values, f.key, e.target.value)} />;
      return <div key={id} className={f.key === 'periods' || f.key === 'notes' ? 'space-y-1 sm:col-span-2' : f.type === 'boolean' ? 'flex items-center gap-2' : 'space-y-1'}><label htmlFor={id} className="text-sm font-medium">{f.key === 'civility' && fr ? 'Civilité' : f.label || f.key}{f.required ? ' *' : ''}</label>{control}</div>;
    });
  }
  return <>
    <Button size="sm" onClick={() => { setOpen(true); if (!requestId) setRequestId(crypto.randomUUID()); }}><Plus className="mr-2 h-4 w-4" />{fr ? 'Créer un contact / une structure' : 'Create contact / organization'}</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{fr ? 'Nouveau contact ou structure' : 'New contact or organization'}</DialogTitle></DialogHeader>
      {isFetching && !config ? <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />{fr ? 'Chargement du formulaire…' : 'Loading form…'}</div> : error ? <p role="alert" className="text-destructive">{error.message}</p> : config ? <form className="space-y-5" onSubmit={e => { e.preventDefault(); mutation.mutate(); }}>
        <fieldset disabled={Boolean(started)} className="space-y-5">
          <div className="flex flex-wrap gap-2">{(['contact', 'structure', 'both'] as const).map(value => <Button key={value} type="button" size="sm" variant={mode === value ? 'default' : 'outline'} onClick={() => setMode(value)}>{value === 'contact' ? 'Contact' : value === 'structure' ? 'Structure' : fr ? 'Contact + nouvelle structure' : 'Contact + new organization'}</Button>)}</div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" disabled={!connected} checked={sync && connected} onChange={e => setSync(e.target.checked)} />{fr ? 'Créer également dans Orfeo' : 'Also create in Orfeo'}</label>
          {connected && sync && config.warnings.length > 0 && <p role="alert" className="text-destructive">{config.warnings.join(' · ')}</p>}
          {connected && sync && config.throttled && <p className="text-xs text-muted-foreground">{fr ? 'Orfeo limite temporairement le rythme des requêtes : les champs standards sont affichés.' : 'Orfeo is currently rate-limiting requests: standard fields are displayed.'}</p>}
          {mode !== 'structure' && <section className="space-y-3"><h3 className="font-semibold">{fr ? 'Personne et coordonnées' : 'Person & contact information'}</h3><div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="person-civilite" className="text-sm font-medium">{fr ? 'Civilité' : 'Title'}</label>
              <select id="person-civilite" className={selectClass} value={customFields['civilite'] ?? ''} onChange={e => setCustomFields({ ...customFields, civilite: e.target.value })}>
                <option value="">—</option>
                <option value="Mme">Mme</option>
                <option value="M.">M.</option>
              </select>
              {connected && sync && <p className="text-xs text-muted-foreground">{fr ? 'Enregistrée dans Liame (Orfeo ne permet pas de choisir une civilité existante via l’API).' : 'Saved in Liame (Orfeo API does not accept existing titles on creation).'}</p>}
            </div>
            {fields(connected && sync ? schemas['person'] ?? [] : localPerson, person, setPerson, 'person')}
            <div className="space-y-1"><label htmlFor="new-email" className="text-sm font-medium">Email *</label><Input id="new-email" type="email" required value={email} onChange={e => setEmail(e.target.value)} /></div>
            <div className="space-y-1"><label htmlFor="new-phone" className="text-sm font-medium">{fr ? 'Téléphone' : 'Phone'}</label><Input id="new-phone" type="tel" value={phone} onChange={e => setPhone(e.target.value)} /></div>
            <div className="space-y-1"><label htmlFor="email-notes" className="text-sm font-medium">{fr ? 'Notes sur l’adresse email' : 'Email notes'}</label><Input id="email-notes" value={emailNotes} onChange={e => setEmailNotes(e.target.value)} maxLength={400} /></div>
            <div className="space-y-1"><label htmlFor="phone-notes" className="text-sm font-medium">{fr ? 'Notes sur le téléphone' : 'Phone notes'}</label><Input id="phone-notes" value={phoneNotes} onChange={e => setPhoneNotes(e.target.value)} maxLength={400} /></div>
            <div className="space-y-1"><label htmlFor="new-photo" className="text-sm font-medium">Photo</label><Input id="new-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={async e => { const file = e.target.files?.[0]; if (!file) { setPhoto(null); return; } if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { toast.error('Image JPG, PNG ou WebP attendue'); return; } const reader = new FileReader(); reader.onload = () => { const base64 = String(reader.result).split(',')[1]; if (base64) setPhoto({ name: file.name, type: file.type as 'image/jpeg' | 'image/png' | 'image/webp', base64 }); }; reader.readAsDataURL(file); }} /></div>
          </div></section>}
          {mode === 'contact' && <div className="space-y-2"><label htmlFor="structure-search" className="text-sm font-medium">{fr ? 'Rattacher à une structure existante' : 'Link to an existing organization'}</label><Input id="structure-search" value={structureSearch} onChange={e => setStructureSearch(e.target.value)} placeholder={fr ? 'Rechercher une structure' : 'Search organizations'} /><select aria-label={fr ? 'Structure existante' : 'Existing organization'} className={selectClass} value={structureId} onChange={e => setStructureId(e.target.value)}><option value="">{fr ? 'Sans structure' : 'No organization'}</option>{records.filter(r => r.resource === 'structure' && (r.id === structureId || r.label.toLocaleLowerCase().includes(structureSearch.toLocaleLowerCase()))).map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select></div>}
          {mode !== 'contact' && <section className="space-y-3"><h3 className="font-semibold">{fr ? 'Nouvelle structure' : 'New organization'}</h3><div className="grid gap-3 sm:grid-cols-2">{fields((connected && sync ? schemas['structure'] ?? [] : localStructure).map(f => f.key === 'name' ? { ...f, required: true } : f), structure, setStructure, 'structure')}</div></section>}
          {mode !== 'structure' && (mode === 'both' || structureId) && <section className="space-y-3"><h3 className="font-semibold">{fr ? 'Rôle dans la structure' : 'Role in organization'}</h3><div className="grid gap-3 sm:grid-cols-2">{fields(connected && sync ? schemas['structureperson'] ?? [] : [{ key: 'title', type: 'string', label: 'Fonction', required: false }], link, setLink, 'link')}</div></section>}
          {mode !== 'structure' && config.customFields.length > 0 && <section className="space-y-3"><h3 className="font-semibold">{fr ? 'Champs personnalisés Liame' : 'Liame custom fields'}</h3><div className="grid gap-3 sm:grid-cols-2">{config.customFields.map(f => <div key={f.key} className="space-y-1"><label htmlFor={`custom-${f.key}`} className="text-sm font-medium">{f.label}</label><Input id={`custom-${f.key}`} type={f.field_type === 'number' ? 'number' : f.field_type === 'date' ? 'date' : 'text'} value={customFields[f.key] ?? ''} onChange={e => setCustomFields({ ...customFields, [f.key]: e.target.value })} /></div>)}</div></section>}
        </fieldset>
        {mutation.data?.error && <p role="alert" className="text-destructive">{mutation.data.error}</p>}
        {mutation.data?.complete ? <div className="flex flex-wrap gap-2"><p className="w-full text-sm text-primary">{fr ? 'Création terminée.' : 'Created successfully.'}</p>{createdId && <Button asChild><Link to="/contact/$id" params={{ id: createdId }} onClick={() => setOpen(false)}>{fr ? 'Ouvrir la fiche' : 'Open contact'}</Link></Button>}<Button type="button" variant="outline" onClick={() => { setPerson({}); setStructure({}); setLink({}); setEmail(''); setPhone(''); setEmailNotes(''); setPhoneNotes(''); setPhoto(null); setCustomFields({}); setStructureId(''); setRequestId(crypto.randomUUID()); mutation.reset(); }}>{fr ? 'Créer un autre' : 'Create another'}</Button></div> : <Button type="submit" disabled={mutation.isPending || !config || (sync && connected && config.warnings.length > 0)}>{mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{partial ? fr ? 'Reprendre la synchronisation' : 'Resume synchronization' : fr ? 'Créer' : 'Create'}</Button>}
      </form> : null}
    </DialogContent></Dialog>
  </>;
}