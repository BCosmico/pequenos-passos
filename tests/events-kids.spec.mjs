import { test, expect } from '@playwright/test';
import { classify } from '../scripts/events/kids.mjs';
import { bandsFor } from '../src/ages.mjs';

const kept = (over) => classify({ title: 'Evento', categories: [], familySection: false, ageText: null, ...over });

test('a family or kids section is evidence by itself', () => {
  expect(kept({ familySection: true })).toEqual({ ages: [] });
});

test('categories naming children, families or babies are evidence', () => {
  expect(kept({ categories: ['Atividades para Crianças'] })).toEqual({ ages: [] });
  expect(kept({ categories: ['Infantil'] })).toEqual({ ages: [] });
  expect(kept({ categories: ['Famílias'] })).toEqual({ ages: [] });
  expect(kept({ categories: ['criancas'] })).toEqual({ ages: [] });
  expect(kept({ categories: ['bebes'] })).toEqual({ ages: [] });
  expect(kept({ categories: ['Literatura'] })).toBeNull();
});

test('title phrases are evidence: bebé, criança, infantil, em família, para famílias, pais e filhos', () => {
  for (const title of ['Hora do Bebé', 'Teatro para Crianças', 'Festival Infantil', 'Leitura em Família', 'Concerto para Famílias', 'Pais e Filhos a Dançar']) {
    expect(kept({ title }), title).toEqual({ ages: [] });
  }
});

test('a bare Família in a title is not evidence (a film name)', () => {
  expect(kept({ title: 'Família Addams' })).toBeNull();
});

test('Cinema with no evidence is not published', () => {
  expect(kept({ title: 'Cinema', categories: ['Cinema'] })).toBeNull();
  expect(kept({ title: 'Cinema', categories: [], familySection: false })).toBeNull();
});

test('an age range in the title is evidence', () => {
  expect(kept({ title: 'Workshop dos 3 aos 6 anos' })).toEqual({ ages: ['preschool'], ageNote: { source: 'text', text: 'dos 3 aos 6 anos' } });
});

test('titles marked for adults or seniors are dropped, even with child evidence', () => {
  expect(kept({ title: 'Sessão M/16 para Famílias', familySection: true })).toBeNull();
  expect(kept({ title: 'Sessão M/18', familySection: true })).toBeNull();
  expect(kept({ title: 'Teatro para adultos', familySection: true })).toBeNull();
  expect(kept({ title: 'Tarde para seniores', familySection: true })).toBeNull();
  expect(kept({ title: 'Tarde de sénior com crianças', familySection: true })).toBeNull();
});

test('"6-36 meses" gives baby and toddler, with the wording as written', () => {
  expect(classify({ title: 'Brincar com bebés 6-36 meses', familySection: true, categories: [], ageText: null }))
    .toEqual({ ages: ['baby', 'toddler'], ageNote: { source: 'text', text: '6-36 meses' } });
});

test('ranges of years, months to years and minimum-only wording', () => {
  expect(classify({ title: 'Oficina dos 3 aos 6 anos', familySection: true }).ages).toEqual(['preschool']);
  expect(classify({ title: 'Oficina 3 a 6 anos', familySection: true }).ages).toEqual(['preschool']);
  expect(classify({ title: 'Roda dos 6 meses aos 3 anos', familySection: true }))
    .toEqual({ ages: ['baby', 'toddler'], ageNote: { source: 'text', text: 'dos 6 meses aos 3 anos' } });
  expect(classify({ title: 'Oficina a partir dos 3 anos', familySection: true }).ages).toEqual(bandsFor({ min: 3, unit: 'years' }));
  expect(classify({ title: 'Sessão até aos 3 anos', familySection: true }).ages).toEqual(['baby', 'toddler']);
});

test('M/3 and "maiores de 3" are minimum-only, on an event already kept', () => {
  expect(classify({ title: 'Cinema M/3', familySection: true }).ages).toEqual(bandsFor({ min: 3, unit: 'years' }));
  expect(classify({ title: 'Cinema para crianças maiores de 3', familySection: true }).ageNote.text).toBe('maiores de 3');
  expect(classify({ title: 'Cinema M/3', familySection: false, categories: [] })).toBeNull();
  expect(classify({ title: 'Cinema a partir dos 3 anos', familySection: false, categories: [] })).toBeNull();
});

test('"para bebés" and ageText "bebés" are 0 to 12 months', () => {
  expect(classify({ title: 'Massagem para bebés', familySection: true }))
    .toEqual({ ages: ['baby'], ageNote: { source: 'text', text: 'para bebés' } });
  expect(classify({ title: 'Roda de leitura', familySection: true, ageText: 'bebés' }))
    .toEqual({ ages: ['baby'], ageNote: { source: 'text', text: 'bebés' } });
});

test('no age wording means unknown: ages empty and no ageNote', () => {
  const result = classify({ title: 'Oficina para crianças', familySection: true, ageText: 'Para toda a família' });
  expect(result).toEqual({ ages: [] });
  expect(result).not.toHaveProperty('ageNote');
});
