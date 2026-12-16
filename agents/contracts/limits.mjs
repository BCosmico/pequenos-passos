export const SCHEMA_VERSION = 1;
export const LIMITS = Object.freeze({
  commentChars: 500,        // matches data/comments.json and src/community.ts
  rationaleChars: 1000,
  draftChars: 1000,
  sourcesMax: 5,
  listMax: 50,
  claimMinMinutes: 5,
  claimMaxMinutes: 120,
  claimDefaultMinutes: 30,
  restBodyBytes: 16 * 1024,
  graceMessageChars: 20000,  // intake: anything longer is only flagged, never stored
});
export const OBSERVATION_FIELDS = ['parking', 'shade', 'stroller', 'cafe'];
// Values accepted for amenity proposals; mirrors scripts/community.mjs.
export const AMENITY_VALUES = Object.freeze({
  parking: ['free', 'paid', 'available', 'none'],
  shade: ['abundant', 'partial', 'available', 'none'],
  stroller: ['easy', 'difficult', 'accessible', 'no'],
  cafe: ['onsite', 'nearby', 'view', 'none'],
});
