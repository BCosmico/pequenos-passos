// Events that may be shown beside ads (plan 018): sources that forbid commercial use are left out.
export function adSafeEvents(events, register) {
  const barred = new Set(register.filter((s) => s.commercialUse === 'no').map((s) => s.key));
  return events.filter((e) => !barred.has(e.source));
}
