import type { ArchipelagoMemory, ArchipelagoResult } from '../archipelago/memory';
import type { MungapMemory, MungapOperation, MungapResult } from '../mungap/memory';

/** Capture the current route before starting an activity. The caller can reject
 * completion if the player has chosen/reset a route during a pending save. */
export type BeginActivity = () => (() => void) | undefined;

export function wasInkRecorded(before: ArchipelagoMemory, result: ArchipelagoResult): boolean {
  const after = result.memory;
  return result.ok && result.changed === true && !!result.resultId &&
    after.generation === before.generation && after.epoch === before.epoch &&
    after.version === before.version + 1 && !before.inks.some(ink => ink.id === result.resultId) &&
    after.inks.some(ink => ink.id === result.resultId);
}

/** The design requires a confirmed planter: exclude unrelated ceramic forms,
 * watering/growth/placement and preview-only actions. */
export function isPlanterConfirm(op: MungapOperation): boolean {
  return (op.action === 'firstWork' || op.action === 'createPot' || op.action === 'editPot') &&
    ['round', 'square', 'onggi', 'succulent', 'wall'].includes(op.design.form);
}

export function wasPotConfirmed(before: MungapMemory, op: MungapOperation, result: MungapResult): boolean {
  if (!isPlanterConfirm(op) || !result.ok || result.changed !== true || !result.result) return false;
  const after = result.memory;
  if (after.generation !== before.generation || after.epoch !== before.epoch || after.version !== before.version + 1) return false;
  const old = before.pots.find(pot => pot.id === result.result);
  const saved = after.pots.find(pot => pot.id === result.result);
  if (!saved) return false;
  return op.action === 'editPot' ? !!old && old.id === op.potId && saved.revision === old.revision + 1 : !old;
}

/** The integrated pottery+decoration transaction reports its own change flag;
 * its owner revision is separately checked to avoid awarding an archive-only update. */
export function changedMungapOwner(before: MungapMemory, result: ArchipelagoResult): boolean {
  const after = result.owners.mungap;
  return result.ok && result.changed === true && after.generation === before.generation &&
    after.epoch === before.epoch && after.version === before.version + 1;
}
