import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rotateSelectionItem } from '../src/components/tactic-rotation.ts';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('rotates positions and individual orientations around the selection center', () => {
  const center = { x: 400, y: 300 };
  const token = rotateSelectionItem({ x: 300, y: 300 }, { x: 0, y: 0 }, center, 30, 90);
  const shape = rotateSelectionItem({ x: 0, y: 0 }, { x: 500, y: 300 }, center, -45, 90);
  near(token.x, 400);
  near(token.y, 200);
  assert.equal(token.rotation, 120);
  near(shape.x, -100);
  near(shape.y, 100);
  assert.equal(shape.rotation, 45);
});

test('reverses a rotation and wraps orientations into the supported range', () => {
  const center = { x: 10, y: 20 };
  const start = { x: 30, y: 40 };
  const pivot = { x: 4, y: -3 };
  const rotated = rotateSelectionItem(start, pivot, center, 170, 45);
  assert.equal(rotated.rotation, -145);
  const restored = rotateSelectionItem(rotated, pivot, center, rotated.rotation, -45);
  near(restored.x, start.x);
  near(restored.y, start.y);
  assert.equal(restored.rotation, 170);
});
