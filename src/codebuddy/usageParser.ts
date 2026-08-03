import { CodeBuddyRawUsage, CodeBuddyUsage, CodeBuddyUsageInfo, CodeBuddyUsagePage } from './codebuddyTypes';

const RECENT_LIMIT = 5;

/**
 * 解析真实逐次消费记录并计算今日消耗。
 * @author ddj 2026年08月03号
 * @param page 原始消费明细分页数据。
 * @param now 当前本地时间。
 * @returns 今日消耗和最近记录。
 */
export function parseUsage(page: CodeBuddyUsagePage, now = new Date()): CodeBuddyUsageInfo {
	const rows = Array.isArray(page.data) ? page.data : [];
	const unique = new Map<string, CodeBuddyUsage>();
	for (const [index, row] of rows.entries()) {
		const usage = parseRow(row, index);
		if (!usage || unique.has(usage.requestId)) continue;
		unique.set(usage.requestId, usage);
	}
	const records = [...unique.values()].sort((left, right) => right.requestTime - left.requestTime);
	const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
	const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
	const todayUsed = records.reduce((sum, item) => {
		return item.requestTime >= start && item.requestTime < end ? sum + item.credit : sum;
	}, 0);
	return { todayUsed, recent: records.slice(0, RECENT_LIMIT), available: true };
}

/**
 * 解析单条真实消费记录。
 * @author ddj 2026年08月03号
 * @param raw 服务端原始记录。
 * @param index 当前记录序号。
 * @returns 标准记录；无效或非扣减记录返回 undefined。
 */
function parseRow(raw: CodeBuddyRawUsage, index: number): CodeBuddyUsage | undefined {
	const credit = Number(raw.credit);
	const requestTime = parseTime(raw.requestTime);
	if (!Number.isFinite(credit) || credit <= 0 || requestTime === undefined) return undefined;
	const requestId = readText(raw.requestId) ?? `usage-${requestTime}-${index}`;
	return {
		requestId,
		credit,
		requestTime,
		model: readText(raw.model),
		client: readText(raw.client),
		description: readText(raw.inputTrunc, raw.input)
	};
}

/**
 * 读取首个非空文本。
 * @author ddj 2026年08月03号
 * @param values 候选值。
 * @returns 首个非空文本。
 */
function readText(...values: unknown[]): string | undefined {
	return values.find((value): value is string => typeof value === 'string' && value.trim().length > 0)?.trim();
}

/**
 * 解析服务端记录时间。
 * @author ddj 2026年08月03号
 * @param value 原始时间文本。
 * @returns 毫秒时间戳。
 */
function parseTime(value: unknown): number | undefined {
	if (typeof value !== 'string' || value.length === 0) return undefined;
	const parsed = Date.parse(value.replace(' ', 'T'));
	return Number.isFinite(parsed) ? parsed : undefined;
}
