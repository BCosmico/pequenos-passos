// Converts rows of the control sheet's Intake tab into task drafts for the queue processor, and mirrors queue statuses back.
// The logic lives in agents/contracts/processor-core.cjs, which the Apps Script processor runs too; this file only adapts it to the simulator.
import { createRequire } from 'node:module';
import { textSafety as ts } from '../contracts/index.mjs';

const core = createRequire(import.meta.url)('../contracts/processor-core.cjs');
const processor = core.createProcessor({ ts, validate: () => [], schemas: {}, LIMITS: {} });   // only the pure row helpers are used here

export const INTAKE_COLS = core.INTAKE_COLS;
export const rowsToDrafts = values => processor.rowsToDrafts(values);

/**
 * Mirrors the queue's task status into the Intake tab's `status` column, matched by message ID.
 * Without it the owner dashboard (Status tab: pendingIntake, oldestPending*) would count every row ever indexed.
 * The Apps Script processor calls the same function after each run. Rows without a task (e.g. 'ignored') are left alone.
 */
export const syncIntakeStatuses = (intakeSheet, engine) => processor.syncIntakeStatuses(intakeSheet, engine.c.rows('tasks'));
