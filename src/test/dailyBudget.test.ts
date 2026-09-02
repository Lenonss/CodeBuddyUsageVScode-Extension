import assert from 'node:assert/strict';
import test from 'node:test';
import { makeDailyBudget } from '../codebuddy/dailyBudget';
import { CodeBuddyPack, CodeBuddyQuota } from '../codebuddy/codebuddyTypes';

/**
 * 构造最小标准化配额包。
 * @author ddj 2026年09月02号
 * @param partial 覆盖字段。
 * @returns 标准化配额包。
 */
function pack(partial: Partial<CodeBuddyPack>): CodeBuddyPack {
	return { key: 'p', name: 'P', kind: 'gift', total: 0, used: 0, remaining: 0, remainingPercent: 0, ...partial };
}

/**
 * 构造最小标准化配额结果。
 * @author ddj 2026年09月02号
 * @param packs 配额包列表。
 * @returns 标准化配额结果。
 */
function quota(packs: CodeBuddyPack[]): CodeBuddyQuota {
	return { packs, updatedAt: 0 };
}

test('splits single pack remaining by natural days', () => {
	const now = new Date(2026, 8, 2, 12).getTime();
	const end = new Date(2026, 8, 5, 10).getTime();
	const daily = makeDailyBudget(quota([pack({ remaining: 400, endTime: end })]), 0, now);
	assert.equal(daily.total, 100);
	assert.equal(daily.used, 0);
	assert.equal(daily.remaining, 100);
	assert.equal(daily.days, 4);
});

test('treats pack ending today as a single day', () => {
	const now = new Date(2026, 8, 2, 12).getTime();
	const end = new Date(2026, 8, 2, 23).getTime();
	const daily = makeDailyBudget(quota([pack({ remaining: 250, endTime: end })]), 0, now);
	assert.equal(daily.total, 250);
	assert.equal(daily.days, 1);
});

test('stacks daily quota of multiple valid packs', () => {
	const now = new Date(2026, 8, 2, 12).getTime();
	const endSep5 = new Date(2026, 8, 5, 10).getTime();
	const endSep4 = new Date(2026, 8, 4, 10).getTime();
	const daily = makeDailyBudget(quota([
		pack({ remaining: 400, endTime: endSep5 }),
		pack({ remaining: 600, endTime: endSep4 })
	]), 0, now);
	assert.equal(daily.total, 300);
	assert.equal(daily.days, 4);
});

test('skips packs without an end time', () => {
	const now = new Date(2026, 8, 2, 12).getTime();
	const endSep5 = new Date(2026, 8, 5, 10).getTime();
	const daily = makeDailyBudget(quota([
		pack({ remaining: 400, endTime: endSep5 }),
		pack({ remaining: 999 })
	]), 0, now);
	assert.equal(daily.total, 100);
	assert.equal(daily.days, 4);
});

test('skips packs already expired', () => {
	const now = new Date(2026, 8, 2, 12).getTime();
	const endToday = new Date(2026, 8, 2, 23).getTime();
	const expired = new Date(2026, 7, 31).getTime();
	const daily = makeDailyBudget(quota([
		pack({ remaining: 500, endTime: endToday, validUntil: expired })
	]), 0, now);
	assert.equal(daily.total, 0);
	assert.equal(daily.days, 0);
});

test('deducts today usage and clamps remaining at zero', () => {
	const now = new Date(2026, 8, 2, 12).getTime();
	const end = new Date(2026, 8, 5, 10).getTime();
	const base = quota([pack({ remaining: 400, endTime: end })]);
	assert.equal(makeDailyBudget(base, 50, now).remaining, 50);
	assert.equal(makeDailyBudget(base, 150, now).remaining, 0);
	assert.equal(makeDailyBudget(base, -5, now).remaining, 100);
	assert.equal(makeDailyBudget(base, Number.NaN, now).remaining, 100);
});
