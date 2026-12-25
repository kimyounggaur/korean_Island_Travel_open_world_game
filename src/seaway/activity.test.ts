import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../journal/store';
import type { ArchipelagoOperation, InkDraft } from '../archipelago/memory';
import { applyMungapOperation, defaultMungap, type MungapOperation } from '../mungap/memory';
import { defaultPotteryDesign } from '../mungap/pottery';
import { changedMungapOwner, isPlanterConfirm, wasInkRecorded, wasPotConfirmed } from './activity';

const ink: InkDraft = {
  kind: 'ink', terrainRev: 'dj-test-1', modelRef: 'prototype-m2-s2-v1', frameRev: 1,
  gameMinute: 600, waterMm: 200, direction: 'join', ridge: Array.from({ length: 65 }, (_, i) => i + 1), baseline: 0,
};
const firstWork = { id: 'first', action: 'firstWork', design: defaultPotteryDesign() } as const;

describe('M-6 activity evidence: actual successful local transactions', () => {
  it('counts a newly saved ink once, not a prior or failed operation or an old generation', async () => {
    const store = new MemoryStore();
    const before = (await store.loadArchipelago()).memory;
    const op: ArchipelagoOperation = { id: 'first-ink', action: 'addInk', ink };
    const saved = await store.saveArchipelago(before, op);
    expect(wasInkRecorded(before, saved)).toBe(true);
    expect(wasInkRecorded(saved.memory, saved)).toBe(false);
    const retry = await store.saveArchipelago(before, op);
    expect(retry.ok).toBe(true);
    expect(wasInkRecorded(before, retry)).toBe(false);
    const stale = await store.saveArchipelago(before, { ...op, id: 'stale-ink' });
    expect(wasInkRecorded(before, stale)).toBe(false);
    await store.clear();
    const cleared = await store.saveArchipelago(before, op);
    expect(wasInkRecorded(before, cleared)).toBe(false);
  });

  it('requires a new successful planter write; a replay or already existing pot is not progress', () => {
    const before = defaultMungap();
    const saved = applyMungapOperation(before, before, firstWork);
    expect(wasPotConfirmed(before, firstWork, saved)).toBe(true);
    const retry = applyMungapOperation(saved.memory, before, firstWork);
    expect(retry.ok).toBe(true);
    expect(retry.changed).toBe(false);
    expect(wasPotConfirmed(before, firstWork, retry)).toBe(false);
    expect(wasPotConfirmed(saved.memory, firstWork, saved)).toBe(false);
    const conflict = applyMungapOperation(saved.memory, before, { ...firstWork, id: 'conflict' });
    expect(wasPotConfirmed(before, firstWork, conflict)).toBe(false);
    const cleared = applyMungapOperation(defaultMungap(1), before, firstWork);
    expect(wasPotConfirmed(before, firstWork, cleared)).toBe(false);
  });

  it('accepts real planter creation or revision changes, not unrelated pottery and movement', () => {
    let before = defaultMungap();
    const create: MungapOperation = { id: 'planter', action: 'createPot', design: defaultPotteryDesign('wall') };
    const saved = applyMungapOperation(before, before, create);
    expect(wasPotConfirmed(before, create, saved)).toBe(true);
    before = saved.memory;
    const p = before.pots[0];
    const unchanged = { id: 'same', action: 'editPot', potId: p.id, revision: p.revision, design: p.design } as const;
    const noChange = applyMungapOperation(before, before, unchanged);
    expect(noChange.ok).toBe(true);
    expect(wasPotConfirmed(before, unchanged, noChange)).toBe(false);
    const edit = { ...unchanged, id: 'edit', design: defaultPotteryDesign('wall', 'milk') } as const;
    expect(wasPotConfirmed(before, edit, applyMungapOperation(before, before, edit))).toBe(true);
    const move = { id: 'move', action: 'movePot', potId: p.id, revision: p.revision, location: 'shelf' } as const;
    expect(isPlanterConfirm(move)).toBe(false);
    expect(wasPotConfirmed(before, move, applyMungapOperation(before, before, move))).toBe(false);
    const cup = { ...create, id: 'cup', design: defaultPotteryDesign('cup') } as const;
    const cupMade = applyMungapOperation(before, before, cup);
    expect(cupMade.ok).toBe(true);
    expect(wasPotConfirmed(before, cup, cupMade)).toBe(false);
  });

  it('counts first planter atomically decorated in archipelago storage; exact retry is not a change', async () => {
    const store = new MemoryStore();
    const before = await store.loadArchipelago();
    const op: ArchipelagoOperation = { id: firstWork.id, action: 'mungap', expected: before.owners.mungap, operation: firstWork, motifs: {} };
    const saved = await store.saveArchipelago(before.memory, op);
    const change = (r: typeof saved) => ({ ok: r.ok, changed: changedMungapOwner(before.owners.mungap, r), result: r.resultId, writable: r.ownerWritable.mungap, memory: r.owners.mungap });
    expect(wasPotConfirmed(before.owners.mungap, firstWork, change(saved))).toBe(true);
    const retry = await store.saveArchipelago(before.memory, op);
    expect(retry.ok).toBe(true);
    expect(wasPotConfirmed(before.owners.mungap, firstWork, change(retry))).toBe(false);
  });
});
