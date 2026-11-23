import test from 'node:test';
import assert from 'node:assert/strict';
import { focusPoster } from '../src/lib/focus-navigation.js';

test('poster arrows follow actual rows and columns without intercepting text inputs', () => {
  let focused = null, prevented = 0;
  const posters = [[0, 0], [120, 0], [0, 200], [120, 200]].map(([left, top], index) => ({
    matches: () => true, getBoundingClientRect: () => ({ left, top, width: 100, height: 160, right: left + 100 }),
    ownerDocument: { defaultView: { innerWidth: 500 } }, closest: () => ({ querySelectorAll: () => posters }),
    focus: () => { focused = index; }, scrollIntoView: options => assert.equal(options.behavior, 'auto')
  }));
  const press = (target, key) => focusPoster({ target, key, preventDefault: () => prevented++ });
  press(posters[0], 'ArrowRight'); assert.equal(focused, 1);
  press(posters[0], 'ArrowDown'); assert.equal(focused, 2);
  press(posters[3], 'ArrowUp'); assert.equal(focused, 1);
  press({ matches: () => false }, 'ArrowRight'); assert.equal(prevented, 3);
  posters[1].getBoundingClientRect = () => ({ left: 700, top: 0, width: 100, height: 160, right: 800 });
  press(posters[0], 'ArrowRight'); assert.equal(focused, 1, 'horizontal shelves can scroll to an offscreen poster');
});
