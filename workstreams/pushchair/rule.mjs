// Proposed pushchair rules (plan 003). Pure functions: no I/O, no UI.
// A place qualifies for a pushchair filter only when the entrance AND the route to the play area
// are confirmed for pushchairs (or explicitly for reduced-mobility users including prams),
// and no barrier is obstructed and no evidence conflicts.
export const STATUS = ['confirmed', 'obstructed', 'unknown'];

const pushchairScope = scope => scope === 'pushchair' || scope === 'pushchair+wheelchair';

export function qualifies(a) {
  if (a.conflict) return false;
  if (a.entrance.status !== 'confirmed' || !pushchairScope(a.entrance.scope)) return false;
  if (a.route_to_play_area.status !== 'confirmed' || !pushchairScope(a.route_to_play_area.scope)) return false;
  if ((a.barriers ?? []).some(b => b.status === 'obstructed')) return false;
  return true;
}

// Label codes; text lives in LABELS. Order matters: first match wins.
export function labelCode(a) {
  if ((a.barriers ?? []).some(b => b.status === 'obstructed') || a.route_to_play_area.status === 'obstructed') return 'obstructed';
  if (a.conflict) return 'conflict';
  const sand = a.surface?.status === 'confirmed' && /^(sand|gravel)$/.test(a.surface.kind ?? '');
  if (qualifies(a)) return sand ? 'route_confirmed_sand' : 'route_confirmed';
  if (a.entrance.status === 'confirmed' && pushchairScope(a.entrance.scope)) return sand ? 'entrance_only_sand' : 'entrance_only';
  return 'unknown'; // includes a generic ramp or accessibility icon
}

export const LABELS = {
  route_confirmed: { pt: 'Percurso com carrinho confirmado até ao parque infantil', en: 'Pushchair route to the playground confirmed' },
  route_confirmed_sand: { pt: 'Percurso confirmado; o parque infantil tem piso de areia', en: 'Route confirmed; the play area has a sand surface' },
  entrance_only: { pt: 'Entrada com rampa; percurso até ao parque infantil por confirmar', en: 'Ramp at the entrance; route to the playground not confirmed' },
  entrance_only_sand: { pt: 'Entrada com rampa, depois areia; percurso por confirmar', en: 'Ramp at the entrance, then sand; route not confirmed' },
  obstructed: { pt: 'Degraus ou obstáculo no percurso: não adequado a carrinhos', en: 'Steps or a barrier on the route: not suitable for pushchairs' },
  conflict: { pt: 'Fontes contraditórias sobre o acesso; confirme no local', en: 'Sources disagree about access; check on site' },
  unknown: { pt: 'Acesso com carrinho por confirmar', en: 'Pushchair access not confirmed' },
};
