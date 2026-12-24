import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTokenStatus } from '../src/components/token-status.ts';

class Element {
  constructor(tag) {
    this.tag = tag;
    this.attributes = {};
    this.children = [];
    this.style = {};
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name]; }
  append(...children) {
    for (const child of children) child.parent = this;
    this.children.push(...children);
  }
  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }
  remove() { this.parent.children = this.parent.children.filter((child) => child !== this); }
  querySelector(selector) {
    const name = selector.replace(':scope > ', '');
    return this.children.find((child) => name.startsWith('.') ? child.getAttribute('class') === name.slice(1) : child.tag === name) ?? null;
  }
}

test('token statuses display both SVG icons and prioritize the cursed outline', () => {
  const previousDocument = globalThis.document;
  globalThis.document = { createElementNS: (_, tag) => new Element(tag) };
  try {
    const token = new Element('g');
    const body = new Element('g');
    body.setAttribute('class', 'body');
    token.append(body);

    setTokenStatus(token, true, false, 20, 2, 0.5);
    const badge = token.querySelector('.status-badge');
    const outline = body.querySelector('.status-outline');
    assert.deepEqual(badge.children.map((icon) => icon.getAttribute('data-status')), ['poisoned']);
    assert.equal(badge.children[0].getAttribute('transform'), 'translate(12 -44) scale(1.3333333333333333)');
    assert.equal(badge.children[0].querySelector('path').getAttribute('fill'), '#53e052');
    assert.equal(badge.getAttribute('opacity'), '0.5');
    assert.equal(outline.getAttribute('stroke'), '#53e052');

    setTokenStatus(token, true, true, 20, 2, 0.5);
    assert.deepEqual(badge.children.map((icon) => icon.getAttribute('data-status')), ['poisoned', 'cursed']);
    assert.notEqual(badge.children[0].getAttribute('transform'), badge.children[1].getAttribute('transform'));
    assert.equal(badge.children[1].querySelector('path').getAttribute('fill'), '#c35cff');
    assert.ok(badge.children.every((icon) => icon.children.length === 1 && icon.querySelector('path')));
    assert.equal(outline.getAttribute('stroke'), '#c35cff');
    setTokenStatus(token, true, false, 20, 1, 1);
    assert.deepEqual(badge.children.map((icon) => icon.getAttribute('data-status')), ['poisoned']);
    assert.equal(outline.getAttribute('stroke'), '#53e052');
    setTokenStatus(token, false, true, 20, 1, 1);
    assert.deepEqual(badge.children.map((icon) => icon.getAttribute('data-status')), ['cursed']);
    assert.equal(outline.getAttribute('stroke'), '#c35cff');
    setTokenStatus(token, false, false, 20, 1, 1);
    assert.equal(token.querySelector('.status-badge'), null);
    assert.equal(body.querySelector('.status-outline'), null);
  } finally {
    globalThis.document = previousDocument;
  }
});
