import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
const { it } = process.env.VITEST ? await import('vitest') : await import('node:test');

const cli = new URL('./refresh_codex_reference.mjs', import.meta.url).href;
const row = {
  model: 'gpt-6.3-astra', serviceTier: 'standard', measurementBasis: 'single_model_quota_intervals',
  cohort: { subscriptionVariant: 'pro_x20' }, quotaWindow: { windowDurationMins: 10080 },
  sampleCount: 1, observedQuotaPoints: 5.5, fullWindowRawContext: 1200,
};

// Run the actual maintainer entry point without fetching data or touching the bundled snapshot.
function refresh(rows) {
  const runner = `
    import fs from 'node:fs/promises';
    import { syncBuiltinESMExports } from 'node:module';
    import assert from 'node:assert/strict';
    const cli = process.argv[1];
    const reference = new URL('../src/services/codex_weekly_reference.json', cli).href;
    fs.readFile = async (url) => {
      assert.equal(url.href, reference);
      return JSON.stringify({ community: { dataThrough: '2020-01-01T00:00:00Z' } });
    };
    fs.writeFile = async (url, raw) => {
      assert.equal(url.href, reference);
      process.stdout.write(raw);
    };
    syncBuiltinESMExports();
    globalThis.fetch = async () => ({
      ok: true, json: async () => ({
        schemaVersion: 4, dataThrough: Date.UTC(2020, 1, 1), capacity: { modelSeries: ${JSON.stringify(rows)} },
      }),
    });
    console.log = () => {};
    await import(cli);
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', runner, cli], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout).community.astraWeeklyTokens;
}

it('rejects coercible or fractional evidence instead of publishing capacity', () => {
  for (const invalid of [
    { sampleCount: true }, { sampleCount: '2' }, { sampleCount: 0.25 },
    { observedQuotaPoints: '5.5' }, { observedQuotaPoints: [5] },
  ]) {
    assert.equal(refresh([{ ...row, ...invalid }]), null);
  }
});

it('keeps genuine capacity despite malformed neighbors but rejects genuine ambiguity', () => {
  assert.equal(refresh([null, row, { ...row, sampleCount: '2' }]), 1200);
  assert.equal(refresh([row, row]), null);
});

it('ignores rows with unusable token capacity before checking for ambiguity', () => {
  for (const capacity of [undefined, null, 0, -1, '1200']) {
    const malformed = { ...row, fullWindowRawContext: capacity };
    assert.equal(refresh([malformed]), null);
    assert.equal(refresh([row, malformed]), 1200);
    assert.equal(refresh([malformed, row]), 1200);
  }
  assert.equal(refresh([row, { ...row, fullWindowRawContext: 2400 }]), null);
});
