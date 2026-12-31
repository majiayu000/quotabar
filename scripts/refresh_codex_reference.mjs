// Maintainer-only snapshot refresh. No user sessions or credentials are involved.
import { readFile, writeFile } from 'node:fs/promises';

const path = new URL('../src/services/codex_weekly_reference.json', import.meta.url);
const { community } = JSON.parse(await readFile(path, 'utf8'));
const response = await fetch('https://codex-quota.manetli.com/public-stats.json', {
  signal: AbortSignal.timeout(20000),
});
if (!response.ok) throw new Error(`Observatory HTTP ${response.status}`);
const { schemaVersion, dataThrough, capacity } = await response.json();
if (schemaVersion !== 4 || !Array.isArray(capacity?.modelSeries)
    || !Number.isSafeInteger(dataThrough) || dataThrough > Date.now()
    || dataThrough < Date.parse(community.dataThrough)) {
  throw new Error('Unexpected or older Codex Observatory snapshot');
}

function matchingCapacity(id) {
  const rows = capacity.modelSeries.filter(row =>
    row?.model === id && row.serviceTier === 'standard'
    && row.measurementBasis === 'single_model_quota_intervals'
    && row.cohort?.subscriptionVariant === 'pro_x20'
    && row.quotaWindow?.windowDurationMins === 10080
    && Number.isSafeInteger(row.sampleCount) && row.sampleCount > 0
    && Number.isFinite(row.observedQuotaPoints) && row.observedQuotaPoints >= 5
    && Number.isFinite(row.fullWindowRawContext) && row.fullWindowRawContext > 0
    && !row.collectionIssue && row.status !== 'collecting');
  return rows.length === 1 ? rows[0].fullWindowRawContext : null;
}

community.dataThrough = new Date(dataThrough).toISOString();
community.astraWeeklyTokens = matchingCapacity('gpt-6.3-astra');
community.solWeeklyTokens = matchingCapacity('gpt-6.2-sol');
await writeFile(path, JSON.stringify({ community }, null, 2) + '\n');
console.log(community);
