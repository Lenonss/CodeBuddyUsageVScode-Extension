import { CodeBuddyRawUsage, CodeBuddyUsage, CodeBuddyUsageInfo, CodeBuddyUsagePage } from './codebuddyTypes';
import { makeUsageStats } from './usageStats';

const RECENT_LIMIT = 5;

/**
 * 解析真实逐次消费记录并计算今日消耗。
 * @author ddj 2026年08月03号
 * @param page 原始消费明细分页数据。
 * @param now 当前本地时间。
 * @returns 今日消耗和最近记录。
 */
export function parseUsage(page: CodeBuddyUsagePage, now = new Date()): CodeBuddyUsageInfo {
	const records = parseRecords(page);
	const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
	const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
	const today = records.filter(item => item.requestTime >= start && item.requestTime < end);
	const stats = makeUsageStats(records);
	const todayUsed = today.reduce((sum, item) => sum + item.credit, 0);
	return { todayUsed, recent: records.slice(0, RECENT_LIMIT), available: true, stats };
}

/**
 * 解析单页真实消费记录并按时间倒序。
 * @author ddj 2026年08月03号
 * @param page 原始消费明细分页数据。
 * @returns 标准化且去重的消费记录。
 */
export function parseRecords(page: CodeBuddyUsagePage): CodeBuddyUsage[] {
	const raw = Array.isArray(page.data) ? page.data : [];
	const list: CodeBuddyUsage[] = [];
	const seen = new Set<string>();
	raw.forEach((entry, index) => {
		const row = parseRow(entry, index);
		if (!row || seen.has(row.requestId)) return;
		seen.add(row.requestId);
		list.push(row);
	});
	return list.sort((left, right) => right.requestTime - left.requestTime);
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
		description: readText(raw.inputTrunc, raw.input),
		cacheHit: readCache(raw)
	};
}

/**
 * 读取服务端明确提供的缓存命中标记。
 * @author ddj 2026年08月03号
 * @param raw 服务端原始记录。
 * @returns 缓存命中状态；没有可靠字段时返回 undefined。
 */
function readCache(raw: CodeBuddyRawUsage): boolean | undefined {
	const value = raw.cacheHit ?? raw.cache_hit ?? raw.cached;
	if (typeof value === 'boolean') return value;
	if (value === 1 || value === '1' || value === 'true') return true;
	if (value === 0 || value === '0' || value === 'false') return false;
	return undefined;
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
