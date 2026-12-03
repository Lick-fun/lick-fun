import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Resolve Cuer from RainbowKit, not the project root: exercise the exact
// transitive dependency installed by the package manager for the modal.
const requireFromRainbowKit = createRequire(import.meta.resolve('@rainbow-me/rainbowkit'));
const { Cuer } = await import(requireFromRainbowKit.resolve('cuer'));

test('RainbowKit QR renderer accepts a WalletConnect URI', () => {
  // Synthetic URI: no real session, wallet account, or relay request.
  const uri = `wc:${'a'.repeat(64)}@2?relay-protocol=irn&symKey=${'b'.repeat(64)}`;
  const svg = renderToStaticMarkup(createElement(Cuer.Root, { value: uri, size: 300, errorCorrection: 'medium' },
    createElement(Cuer.Cells), createElement(Cuer.Finder)));
  assert.match(svg, /<svg\b/);
  assert.match(svg, /<path\b/);
});
