// The first day made of questions: a newcomer's three answers become today's
// main task, frog and steak, so the method is learned on their own day.

import { create, setHighlight } from '../data/store';
import { db } from '../data/db';
import type { Elephant, ISODate, Task } from './types';

export interface FirstDayAnswers {
  main?: string;
  frog?: string;
  elephant?: string;
  step?: string; // the elephant's first steak; asked only after an elephant
}

export interface FirstDayResult {
  main?: Task;
  frog?: Task;
  elephant?: Elephant;
  steak?: Task;
}

const clean = (s?: string) => (s ?? '').trim();

// Empty answers create nothing. A step without an elephant is ignored: it
// has nothing to belong to (the screen never asks for it then).
export async function saveFirstDay(answers: FirstDayAnswers, day: ISODate, d = db): Promise<FirstDayResult> {
  const out: FirstDayResult = {};
  const main = clean(answers.main);
  const frog = clean(answers.frog);
  const elephant = clean(answers.elephant);
  const step = clean(answers.step);
  if (main) {
    out.main = await create<Task>('tasks', { title: main, kind: 'flexible', date: day }, d);
    await setHighlight(day, 'mainTaskId', out.main.id, d);
  }
  if (frog) {
    out.frog = await create<Task>('tasks', { title: frog, kind: 'flexible', tag: 'frog', date: day }, d);
    await setHighlight(day, 'frogId', out.frog.id, d);
  }
  if (elephant) {
    out.elephant = await create<Elephant>('elephants', { title: elephant, status: 'active' }, d);
    if (step) {
      out.steak = await create<Task>('tasks', { title: step, kind: 'flexible', tag: 'steak', elephantId: out.elephant.id, order: 0, date: day }, d);
      await setHighlight(day, 'mainSteakId', out.steak.id, d);
    }
  }
  return out;
}

// What the person sees, step by step. The step question follows only an
// answered elephant.
export type FirstDayStep = 'main' | 'frog' | 'elephant' | 'step' | 'done';

export function nextStep(current: Exclude<FirstDayStep, 'done'>, answers: FirstDayAnswers): FirstDayStep {
  if (current === 'main') return 'frog';
  if (current === 'frog') return 'elephant';
  if (current === 'elephant') return clean(answers.elephant) ? 'step' : 'done';
  return 'done';
}

export const anyAnswer = (a: FirstDayAnswers) => Boolean(clean(a.main) || clean(a.frog) || clean(a.elephant));
