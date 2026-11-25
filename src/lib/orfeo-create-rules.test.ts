import { expect, test } from 'bun:test';
import { creationPayload, writableFields } from './orfeo-create-rules';

function rejection(fn: () => unknown) {
  try { fn(); return ''; } catch (e) { return e instanceof Error ? e.message : ''; }
}
  test('ne propose que les champs disponibles en création, pas les champs système', () => {
    const fields = writableFields({ actions: { POST: { pk: { type: 'integer', read_only: true }, created_by: { type: 'field' }, name: { type: 'string', label: 'Nom', required: true }, city: { type: 'string', label: 'Ville', required: false } } } });
    expect(fields.map(f => f.key)).toEqual(['name', 'city']);
  });
  test('transmet tous les champs disponibles renseignés sans perdre code postal, fonction et période', () => {
    const fields = writableFields({ actions: { POST: { zipcode: { type: 'string' }, title: { type: 'string' }, periods: { type: 'list' } } } });
    expect(creationPayload(fields, { zipcode: '01230', title: 'Programmateur', periods: [6, 9] })).toEqual({ zipcode: '01230', title: 'Programmateur', periods: [6, 9] });
  });
  test('refuse un champ non déclaré modifiable par Orfeo', () => {
    expect(rejection(() => creationPayload([], { created_by: 42 }))).toEqual('Champ non modifiable dans Orfeo : created_by');
  });
  test('refuse les valeurs obligatoires absentes et nombres invalides', () => {
    expect(rejection(() => creationPayload([{ key: 'person', label: 'Personne', type: 'integer', required: true }], {}))).toEqual('Personne : valeur obligatoire');
    expect(rejection(() => creationPayload([{ key: 'region', label: 'Région', type: 'integer', required: false }], { region: 'abc' }))).toEqual('Région : nombre invalide');
  });