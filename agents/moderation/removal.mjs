// A removal request suspends export of the affected place until the owner resolves it.
export class RemovalRegistry {
  constructor(entries = []) { this.entries = entries.map(e => ({ ...e })); }
  open(placeId, taskId, atUtc) {
    if (this.entries.some(e => e.taskId === taskId)) return; // idempotent
    this.entries.push({ placeId, taskId, openedAtUtc: atUtc, status: 'open' });
  }
  /** outcome: "removed" (comment withdrawn) or "kept" (request declined by the owner). */
  resolve(taskId, outcome, atUtc) {
    const e = this.entries.find(x => x.taskId === taskId);
    if (!e) throw new Error('unknown removal request');
    if (!['removed', 'kept'].includes(outcome)) throw new Error('invalid outcome');
    Object.assign(e, { status: 'resolved', outcome, resolvedAtUtc: atUtc });
  }
  suspendedPlaces() { return new Set(this.entries.filter(e => e.status === 'open').map(e => e.placeId)); }
  isSuspended(placeId) { return this.suspendedPlaces().has(placeId); }
  /** Places whose published comments the owner must delete from data/comments.json. */
  /** Latest resolution time of a "removed" outcome for the place, or null. Approvals decided at or before it are withdrawn. */
  withdrawnAt(placeId) {
    const times = this.entries.filter(e => e.status === 'resolved' && e.outcome === 'removed' && e.placeId === placeId).map(e => e.resolvedAtUtc ?? '').sort();
    return times.length ? times.at(-1) : null;
  }
  toWithdraw() { return this.entries.filter(e => e.status === 'resolved' && e.outcome === 'removed').map(e => e.placeId); }
}
