import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTacticHistory } from '../src/components/tactic-history.ts';

test('undo restores edits across steps without undoing navigation or zoom', () => {
  let state = { steps: [[], []], step: 0, view: 1 };
  const history = createTacticHistory(
    () => ({ data: structuredClone(state), content: JSON.stringify(state.steps) }),
    (previous, current) => { state = { ...previous, view: current.view }; },
  );
  history.checkpoint();
  state.steps[0].push({ id: 1 });
  history.checkpoint();
  state.step = 1;
  state.view = 2;
  history.checkpoint();
  state.steps[1].push({ id: 2 });
  history.checkpoint();

  history.undo();
  assert.deepEqual(state, { steps: [[{ id: 1 }], []], step: 1, view: 2 });
  history.undo();
  assert.deepEqual(state, { steps: [[], []], step: 0, view: 2 });
  history.undo();
  assert.deepEqual(state, { steps: [[], []], step: 0, view: 2 });
});

test('clearing history prevents undoing a loaded scene', () => {
  let value = 0;
  const history = createTacticHistory(
    () => ({ data: value, content: String(value) }),
    (previous) => { value = previous; },
  );
  history.checkpoint();
  value = 1;
  history.clear();
  history.undo();
  assert.equal(value, 1);
});
