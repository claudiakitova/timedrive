import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { PlannerDB } from '../data/db';
import { readAll } from '../data/store';
import { anyAnswer, nextStep, saveFirstDay } from './firstDay';

const DAY = '2026-12-21';
let d: PlannerDB;
beforeEach(async () => {
  d = new PlannerDB(`test-${crypto.randomUUID()}`);
  await d.open();
});

describe('first day made of questions', () => {
  it('turns three answers into today\'s main task, frog and steak', async () => {
    const r = await saveFirstDay({ main: ' Pay rent ', frog: 'Call the dentist', elephant: 'Run a half marathon', step: 'Buy running shoes' }, DAY, d);
    const data = await readAll(d);
    expect(data.tasks).toHaveLength(3);
    expect(data.elephants).toHaveLength(1);
    const plan = data.dayPlans.find((p) => p.date === DAY)!;
    expect(plan.mainTaskId).toBe(r.main!.id);
    expect(plan.frogId).toBe(r.frog!.id);
    expect(plan.mainSteakId).toBe(r.steak!.id);
    expect(r.main).toMatchObject({ title: 'Pay rent', kind: 'flexible', date: DAY });
    expect(r.frog).toMatchObject({ tag: 'frog', kind: 'flexible', date: DAY });
    expect(r.steak).toMatchObject({ tag: 'steak', elephantId: r.elephant!.id, order: 0, date: DAY });
    expect(r.elephant).toMatchObject({ title: 'Run a half marathon', status: 'active' });
  });

  it('creates nothing for empty or blank answers', async () => {
    await saveFirstDay({ main: '', frog: '   ' }, DAY, d);
    const data = await readAll(d);
    expect(data.tasks).toHaveLength(0);
    expect(data.elephants).toHaveLength(0);
    expect(data.dayPlans).toHaveLength(0);
  });

  it('keeps an elephant without a step, and ignores a step without an elephant', async () => {
    await saveFirstDay({ elephant: 'Learn Spanish' }, DAY, d);
    let data = await readAll(d);
    expect(data.elephants).toHaveLength(1);
    expect(data.tasks).toHaveLength(0);
    expect(data.dayPlans).toHaveLength(0);

    await saveFirstDay({ step: 'Orphan step' }, DAY, d);
    data = await readAll(d);
    expect(data.tasks).toHaveLength(0);
  });

  it('asks for the first step only after an elephant', () => {
    expect(nextStep('main', {})).toBe('frog');
    expect(nextStep('frog', {})).toBe('elephant');
    expect(nextStep('elephant', { elephant: '  ' })).toBe('done');
    expect(nextStep('elephant', { elephant: 'Learn Spanish' })).toBe('step');
    expect(nextStep('step', { elephant: 'Learn Spanish' })).toBe('done');
  });

  it('knows when nothing was answered', () => {
    expect(anyAnswer({})).toBe(false);
    expect(anyAnswer({ main: ' ', step: 'x' })).toBe(false);
    expect(anyAnswer({ frog: 'x' })).toBe(true);
  });
});
