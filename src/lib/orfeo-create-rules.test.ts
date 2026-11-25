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
  test('exclut civility (objet imbriqué à pk en lecture seule) refusé par Orfeo à la création', () => {
    const fields = writableFields({
      actions: {
        POST: {
          civility: { type: 'nested object', required: false, read_only: false, label: 'Civility', children: { pk: { type: 'integer', read_only: true }, name: { type: 'string', required: true, read_only: false } } },
          first_name: { type: 'string', required: false, read_only: false, label: 'Prénom' },
        },
      },
    });
    expect(fields.map(f => f.key)).toEqual(['first_name']);
  });