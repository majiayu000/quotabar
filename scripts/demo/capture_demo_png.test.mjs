import assert from 'node:assert/strict';
const { test } = process.env.VITEST ? await import('vitest') : await import('node:test');
import { captureDemoPng } from './capture_demo_png.mjs';

function pageWith({ fatal = false, onCapture = () => {} } = {}) {
  return {
    async screenshot(options) {
      assert.deepEqual(options, { type: 'png' }); // Never write the final file before validation.
      onCapture();
      return Buffer.from('synthetic PNG');
    },
    locator(selector) {
      assert.equal(selector, '#quotabar-fatal-error');
      return { count: async () => Number(fatal) };
    },
  };
}

test('returns captured bytes on a healthy page', async () => {
  assert.deepEqual(await captureDemoPng(pageWith(), 'light', []), Buffer.from('synthetic PNG'));
});

test('rejects the app fatal screen even without a Playwright pageerror', async () => {
  await assert.rejects(captureDemoPng(pageWith({ fatal: true }), 'light', []), /light: .*fatal error screen/);
});

test('rejects a pageerror detected during capture', async () => {
  const errors = [];
  const page = pageWith({ onCapture: () => errors.push('synthetic crash') });
  await assert.rejects(captureDemoPng(page, 'dark', errors), /dark: synthetic crash/);
});
