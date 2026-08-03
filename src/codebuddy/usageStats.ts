import { CacheStats, CodeBuddyUsage, UsagePoint, UsageStats } from './codebuddyTypes';
import { UsageGrain } from './usageRange';

const HOUR_MS = 3_600_000;

/**
 * 生成统一的消费详情、趋势和缓存统计。
 * @author ddj 2026年08月03号
 * @param records 已标准化且按时间倒序排列的消费记录。
 * @param grain 趋势聚合粒度。
 * @returns 用量统计展示模型。
 */
export function makeUsageStats(records: CodeBuddyUsage[], grain: UsageGrain = 'hour'): UsageStats {
	const buckets = new Map<number, UsagePoint>();
	let totalUsed = 0;
	let hits = 0;
	let samples = 0;
	for (const record of records) {
		totalUsed += record.credit;
		const time = bucketTime(record.requestTime, grain);
		const point = buckets.get(time) ?? { time, credit: 0, count: 0 };
		point.credit += record.credit;
		point.count += 1;
		buckets.set(time, point);
		if (record.cacheHit === undefined) continue;
		samples += 1;
		if (record.cacheHit) hits += 1;
	}
	return {
		totalUsed,
		count: records.length,
		details: records,
		trend: [...buckets.values()].sort((left, right) => left.time - right.time),
		cache: makeCache(hits, samples, records.length),
		truncated: false
	};
}

/**
 * 计算小时或本地自然日桶起点。
 * @author ddj 2026年08月03号
 * @param time 记录时间戳。
 * @param grain 聚合粒度。
 * @returns 桶起点时间戳。
 */
function bucketTime(time: number, grain: UsageGrain): number {
	if (grain === 'hour') return Math.floor(time / HOUR_MS) * HOUR_MS;
	const date = new Date(time);
	return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * 生成区分不支持和空样本的缓存统计。
 * @author ddj 2026年08月03号
 * @param hits 命中数量。
 * @param samples 有明确缓存字段的样本数。
 * @param total 总记录数。
 * @returns 缓存统计状态。
 */
function makeCache(hits: number, samples: number, total: number): CacheStats {
	if (total === 0) return { status: 'empty' };
	if (samples === 0) return { status: 'unsupported' };
	return { status: 'available', hits, samples, rate: hits / samples };
}
