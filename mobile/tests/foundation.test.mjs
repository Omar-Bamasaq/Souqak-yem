import assert from 'node:assert/strict';
import test from 'node:test';
import { actionState } from '../src/components/action-state.ts';
import { resolveTheme } from '../src/design/theme-mode.ts';
import { canShowStore, getTabs } from '../src/navigation/model.ts';

const guest = { kind: 'guest' };
const member = { kind: 'member', store: 'ineligible' };
const owner = { kind: 'member', store: 'eligible' };

test('guest and member get five tabs with the appropriate account label', () => {
  for (const [viewer, label] of [[guest, 'دخول'], [member, 'حسابي']]) {
    const tabs = getTabs(viewer);
    assert.deepEqual(tabs.map(({ name }) => name), ['index', 'search', 'add', 'messages', 'account']);
    assert.equal(tabs.at(-1).label, label);
    assert.equal(canShowStore(viewer), false);
  }
});

test('a confirmed store is the sixth tab and unknown eligibility is hidden', () => {
  assert.deepEqual(getTabs(owner).map(({ name }) => name), ['index', 'search', 'add', 'messages', 'store', 'account']);
  assert.equal(canShowStore(owner), true);
  assert.equal(canShowStore({ kind: 'member', store: 'unknown' }), false);
});

test('the Add action follows the first two destinations with unique tab IDs', () => {
  for (const viewer of [guest, member, owner]) {
    const names = getTabs(viewer).map(({ name }) => name);
    assert.equal(names.indexOf('add'), 2);
    assert.equal(new Set(names).size, names.length);
  }
});

test('system mode follows Android and manual selection has priority', () => {
  assert.equal(resolveTheme('system', 'dark'), 'dark');
  assert.equal(resolveTheme('system', 'light'), 'light');
  assert.equal(resolveTheme('system', null), 'light');
  assert.equal(resolveTheme('light', 'dark'), 'light');
  assert.equal(resolveTheme('dark', 'light'), 'dark');
});

test('buttons expose busy and disabled states and block repeated submissions while waiting', () => {
  assert.deepEqual(actionState(), { disabled: false, busy: false });
  assert.deepEqual(actionState(true), { disabled: true, busy: false });
  assert.deepEqual(actionState(false, true), { disabled: true, busy: true });
});
