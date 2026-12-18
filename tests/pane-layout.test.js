import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitPaneWidths, PANE_MIN } from '../src/pane-layout.js';

const all = { sidebar: true, editor: true, content: true };
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.01, `${actual} !== ${expected}`);

test('three panes keep sidebar and editor widths and give the rest to the preview', () => {
  const widths = fitPaneWidths(all, { sidebar: 240, editor: 360, content: null }, 1384);
  assert.equal(widths.sidebar, 240);
  assert.equal(widths.editor, 360);
  assert.equal(widths.content, 784);
});

test('window growth is absorbed by the preview pane', () => {
  const widths = fitPaneWidths(all, { sidebar: 240, editor: 360, content: 500 }, 1600);
  assert.equal(widths.sidebar, 240);
  assert.equal(widths.editor, 360);
  assert.equal(widths.content, 1000);
});

test('shrinking takes space from preview first, then splits the rest proportionally', () => {
  const widths = fitPaneWidths(all, { sidebar: 240, editor: 360, content: 784 }, 700);
  close(widths.sidebar, 195);
  close(widths.editor, 285);
  close(widths.content, PANE_MIN.content);
  close(widths.sidebar + widths.editor + widths.content, 700);
});

test('two panes hand the remaining width to the rightmost pane', () => {
  const sidebarAndContent = fitPaneWidths({ sidebar: true, editor: false, content: true }, { sidebar: 240, editor: 360, content: null }, 1000);
  assert.equal(sidebarAndContent.sidebar, 240);
  assert.equal(sidebarAndContent.content, 760);

  const editorAndContent = fitPaneWidths({ sidebar: false, editor: true, content: true }, { sidebar: 240, editor: 360, content: null }, 1000);
  assert.equal(editorAndContent.editor, 360);
  assert.equal(editorAndContent.content, 640);

  const sidebarAndEditor = fitPaneWidths({ sidebar: true, editor: true, content: false }, { sidebar: 240, editor: 360, content: null }, 900);
  assert.equal(sidebarAndEditor.sidebar, 240);
  assert.equal(sidebarAndEditor.editor, 660);
});

test('a single editor or preview pane fills the whole workspace', () => {
  assert.deepEqual(fitPaneWidths({ sidebar: false, editor: true, content: false }, { sidebar: 240, editor: 360, content: null }, 720), { sidebar: 0, editor: 720, content: 0 });
  assert.deepEqual(fitPaneWidths({ sidebar: false, editor: false, content: true }, { sidebar: 240, editor: 360, content: null }, 720), { sidebar: 0, editor: 0, content: 720 });
});

test('a lone sidebar keeps its column width, bounded by its minimum and maximum', () => {
  assert.equal(fitPaneWidths({ sidebar: true, editor: false, content: false }, { sidebar: 240, editor: 360, content: null }, 720).sidebar, 240);
  assert.equal(fitPaneWidths({ sidebar: true, editor: false, content: false }, { sidebar: 999, editor: 360, content: null }, 720).sidebar, 420);
  assert.equal(fitPaneWidths({ sidebar: true, editor: false, content: false }, { sidebar: 999, editor: 360, content: null }, 260).sidebar, 260);
});

test('minimum widths are respected, with a proportional fallback on tiny widths', () => {
  const atMinimum = fitPaneWidths(all, { sidebar: 10, editor: 10, content: 10 }, 500);
  assert.deepEqual(atMinimum, { sidebar: 120, editor: 160, content: 220 });

  const tiny = fitPaneWidths(all, { sidebar: 240, editor: 360, content: null }, 250);
  close(tiny.sidebar + tiny.editor + tiny.content, 250);
  assert.ok(tiny.sidebar >= 60 && tiny.editor >= 80 && tiny.content >= 110);
});

test('all panes collapsed yields zero widths', () => {
  assert.deepEqual(fitPaneWidths({ sidebar: false, editor: false, content: false }, { sidebar: 240, editor: 360, content: null }, 1000), { sidebar: 0, editor: 0, content: 0 });
});