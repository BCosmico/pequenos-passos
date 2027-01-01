// Always derive the asset from public evidence, including for older releases.
export function thumbnail(place) {
  if (['park', 'library', 'museum', 'ludoteca', 'animals'].includes(place.kind)) return place.kind;
  if (place.kind === 'indoorplay') return 'ludoteca';
  if (place.kind !== 'playground' || place.source !== 'cascaisPlay' ||
      !Array.isArray(place.equipment)) return 'playground';
  const has = (item) => place.equipment.includes(item);
  if (has('rotativos')) return 'spin';
  if (has('trepar')) {
    if (has('escorregas')) return 'tower';
    return has('baloiços') ? 'combo' : 'climb';
  }
  if (has('baloiços')) return has('escorregas') ? 'duo' : 'swing';
  return has('escorregas') ? 'slide' : 'playground';
}
