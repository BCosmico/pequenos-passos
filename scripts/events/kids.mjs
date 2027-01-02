// Is this event for children or families, and for which ages? See plan 017, "Relevance" and "Ages".
// classify(raw) -> null (not published) | { ages: string[], ageNote?: { source: 'text', text: string } }
export function classify({ familySection }) {
  return familySection ? { ages: [] } : null;
}
