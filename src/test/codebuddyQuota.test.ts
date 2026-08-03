import assert from 'node:assert/strict';
import test from 'node:test';
import { getAlerts } from '../codebuddy/quotaAlert';
import { parseQuota } from '../codebuddy/quotaParser';
import { sumQuota } from '../codebuddy/quotaSummary';
import { parseUsage } from '../codebuddy/usageParser';

test('parses cycle and gift packs independently', () => {
	const now = Date.UTC(2026, 7, 3);
	const quota = parseQuota({ Response: { Data: { Accounts: [
		{ PackageId: 'cycle', PackageName: 'Monthly', CycleEndTime: now + 10_000, DeductionEndTime: now + 300_000_000, CycleCapacitySizePrecise: '500', CycleCapacityUsedPrecise: '125' },
		{ PackageId: 'gift', PackageName: 'Bonus', CycleEndTime: now + 3_600_000, DeductionEndTime: now + 3_600_000, CapacitySizePrecise: '1500', CapacityUsedPrecise: '100' }
	] } } }, now);
	assert.equal(quota.packs[0].kind, 'cycle');
	assert.equal(quota.packs[0].remaining, 375);
	assert.equal(quota.packs[1].kind, 'gift');
	assert.equal(quota.packs[1].remaining, 1400);
});

test('selects lowest remaining pack and creates stable alerts', () => {
	const now = Date.UTC(2026, 7, 3);
	const quota = parseQuota({ Response: { Data: { Accounts: [
		{ PackageId: 'low', PackageName: 'Low', CycleEndTime: now + 3_600_000, DeductionEndTime: now + 3_600_000, CapacitySizePrecise: 100, CapacityUsedPrecise: 90 },
		{ PackageId: 'ok', PackageName: 'OK', CycleEndTime: now + 7_200_000, DeductionEndTime: now + 7_200_000, CapacitySizePrecise: 100, CapacityUsedPrecise: 10 }
	] } } }, now);
	assert.equal(sumQuota(quota, now).urgent?.key, 'low');
	const alerts = getAlerts(quota, 20, 2, now);
	assert.ok(alerts.some(alert => alert.key === 'low:low'));
	assert.ok(alerts.some(alert => alert.key === 'low:expiring'));
});

test('degrades invalid data without NaN', () => {
	const quota = parseQuota({ Data: { Accounts: [{ PackageName: 'Unknown', CycleCapacitySizePrecise: 'invalid' }] } });
	assert.equal(quota.packs[0].kind, 'unknown');
	assert.equal(quota.packs[0].total, 0);
	assert.equal(quota.packs[0].remainingPercent, 0);
});

test('sums only currently valid pack balances', () => {
	const now = Date.UTC(2026, 7, 3, 12);
	const quota = parseQuota({ Data: { Accounts: [
		{ PackageId: 'expired', CycleEndTime: now - 1, DeductionEndTime: now - 1, CapacitySizePrecise: 100, CapacityUsedPrecise: 100 },
		{ PackageId: 'active', CycleEndTime: now + 1_000, DeductionEndTime: now + 1_000, CapacitySizePrecise: 5000, CapacityUsedPrecise: 125 }
	] } }, now);
	assert.equal(sumQuota(quota, now).remaining, 4875);
});

test('calculates local-day usage and keeps newest unique records', () => {
	const now = new Date(2026, 7, 3, 12);
	const usage = parseUsage({ data: [
		{ requestId: 'old', credit: 9, requestTime: '2026-08-02 23:59:59' },
		{ requestId: 'new', credit: '2.5', model: 'Claude', client: 'IDE', requestTime: '2026-08-03 11:00:00' },
		{ requestId: 'new', credit: '2.5', requestTime: '2026-08-03 11:00:00' },
		{ requestId: 'zero', credit: 0, requestTime: '2026-08-03 10:00:00' }
	] }, now);
	assert.equal(usage.todayUsed, 2.5);
	assert.equal(usage.recent.length, 2);
	assert.equal(usage.recent[0].requestId, 'new');
});
