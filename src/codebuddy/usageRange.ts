import { UsageRequest } from './codebuddyTypes';

export type UsageRange = 'today' | '7d' | '30d';
export type UsageGrain = 'hour' | 'day';

export interface RangeInfo {
	key: UsageRange;
	label: string;
	start: number;
	end: number;
	grain: UsageGrain;
}

/**
 * 生成本地自然日用量范围。
 * @author ddj 2026年08月03号
 * @param key 范围标识。
 * @param now 当前时间。
 * @returns 范围边界和聚合粒度。
 */
export function getRange(key: UsageRange, now = new Date()): RangeInfo {
	const days = key === 'today' ? 1 : key === '7d' ? 7 : 30;
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + 1);
	return { key, label: key === 'today' ? '今日' : `近 ${days} 天`, start: start.getTime(), end: now.getTime(), grain: key === 'today' ? 'hour' : 'day' };
}

/**
 * 生成服务端分页查询参数。
 * @author ddj 2026年08月03号
 * @param range 时间范围。
 * @param page 页码。
 * @param size 每页条数。
 * @returns 消费接口查询参数。
 */
export function makeQuery(range: RangeInfo, page: number, size: number): UsageRequest {
	return { startTime: localTime(new Date(range.start)), endTime: localTime(new Date(range.end)), pageNum: page, pageSize: size };
}

/** @author ddj 2026年08月03号 @description 格式化本地接口时间。 */
function localTime(date: Date): string {
	const pad = (value: number): string => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
