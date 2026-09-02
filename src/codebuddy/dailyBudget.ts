import { CodeBuddyPack, CodeBuddyQuota, DailyBudget } from './codebuddyTypes';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 按有效配额包从今天到结束日的剩余天数均分剩余余额，计算今日可用预算。
 * @author ddj 2026年09月02号
 * @param quota 标准化配额结果。
 * @param todayUsed 今日已消耗积分（消费明细不可用时为 0）。
 * @param now 当前毫秒时间戳。
 * @returns 今日总配额、已消耗与可用剩余。
 */
export function makeDailyBudget(quota: CodeBuddyQuota, todayUsed: number, now = Date.now()): DailyBudget {
	const todayStart = startOfDay(now);
	let total = 0;
	let days = 0;
	for (const pack of quota.packs) {
		const endTime = pack.endTime ?? pack.validUntil;
		if (!isBudgetPack(pack, endTime, now)) continue;
		const packDays = dailyDays(endTime, todayStart);
		total += pack.remaining / packDays;
		days = Math.max(days, packDays);
	}
	const used = Number.isFinite(todayUsed) ? Math.max(0, todayUsed) : 0;
	const remaining = Math.max(0, total - used);
	return { total, used, remaining, days };
}

/**
 * 判断配额包是否参与日预算均分（有效且具有结束时间）。
 * @author ddj 2026年09月02号
 * @param pack 标准化配额包。
 * @param endTime 包结束时间，可能不存在。
 * @param now 当前毫秒时间戳。
 * @returns 是否可参与今日预算均分。
 */
function isBudgetPack(pack: CodeBuddyPack, endTime: number | undefined, now: number): endTime is number {
	if (pack.validUntil !== undefined && pack.validUntil < now) return false;
	return endTime !== undefined && endTime >= now;
}

/**
 * 计算从今天到结束日的本地自然日天数（含结束日当天，至少 1 天）。
 * @author ddj 2026年09月02号
 * @param endTime 包结束时间戳。
 * @param todayStart 今天本地 00:00 时间戳。
 * @returns 剩余自然日天数。
 */
function dailyDays(endTime: number, todayStart: number): number {
	const endStart = startOfDay(endTime);
	return Math.max(1, Math.floor((endStart - todayStart) / DAY_MS) + 1);
}

/**
 * 计算本地自然日 00:00 时间戳。
 * @author ddj 2026年09月02号
 * @param value 毫秒时间戳。
 * @returns 当天本地 00:00。
 */
function startOfDay(value: number): number {
	const date = new Date(value);
	date.setHours(0, 0, 0, 0);
	return date.getTime();
}
