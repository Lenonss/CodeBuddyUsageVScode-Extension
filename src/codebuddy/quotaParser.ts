import { CodeBuddyBilling, CodeBuddyPack, CodeBuddyPackKind, CodeBuddyQuota, CodeBuddyRawPack } from './codebuddyTypes';

const REFILL_GAP = 2 * 24 * 60 * 60 * 1000;

/**
 * 解析 CodeBuddy 资源包，保持周期包和赠送包独立。
 * @author ddj 2026年08月03号
 * @param billing 原始 Billing 响应。
 * @param now 快照时间。
 * @returns 标准化配额快照。
 */
export function parseQuota(billing: CodeBuddyBilling, now = Date.now()): CodeBuddyQuota {
	const data = billing.Response?.Data ?? billing.Data;
	const accounts = Array.isArray(data?.Accounts) ? data.Accounts : [];
	return { packs: accounts.map((pack, index) => parsePack(pack, index)), updatedAt: now };
}

/**
 * 解析单个资源包。
 * @author ddj 2026年08月03号
 * @param raw 原始资源包。
 * @param index 包序号。
 * @returns 标准化资源包。
 */
function parsePack(raw: CodeBuddyRawPack, index: number): CodeBuddyPack {
	const kind = getKind(raw);
	const cycle = kind === 'cycle';
	const total = readNum(raw, cycle ? ['CycleCapacitySizePrecise', 'CycleCapacitySize'] : ['CapacitySizePrecise', 'CapacitySize']);
	const used = readNum(raw, cycle ? ['CycleCapacityUsedPrecise', 'CycleCapacityUsed'] : ['CapacityUsedPrecise', 'CapacityUsed']);
	const safeTotal = Math.max(0, total ?? 0);
	const safeUsed = Math.max(0, used ?? 0);
	const remaining = Math.max(0, safeTotal - safeUsed);
	const percent = safeTotal > 0 ? Math.min(100, remaining / safeTotal * 100) : 0;
	const cycleEnd = parseTime(raw.CycleEndTime);
	const validUntil = parseTime(raw.DeductionEndTime) ?? cycleEnd;
	return {
		key: String(raw.PackageId ?? `${raw.PackageName ?? 'pack'}-${index}`),
		name: String(raw.PackageName ?? `CodeBuddy 配额 ${index + 1}`),
		kind,
		total: safeTotal,
		used: safeUsed,
		remaining,
		remainingPercent: percent,
		endTime: cycle ? cycleEnd : validUntil,
		validUntil
	};
}

/**
 * 判断资源包类型。
 * @author ddj 2026年08月03号
 * @param raw 原始资源包。
 * @returns 周期、赠送或未知类型。
 */
function getKind(raw: CodeBuddyRawPack): CodeBuddyPackKind {
	const cycleEnd = parseTime(raw.CycleEndTime);
	const validEnd = parseTime(raw.DeductionEndTime);
	if (cycleEnd === undefined || validEnd === undefined) return 'unknown';
	return validEnd - cycleEnd > REFILL_GAP ? 'cycle' : 'gift';
}

/**
 * 从候选字段读取有限数值。
 * @author ddj 2026年08月03号
 * @param raw 原始资源包。
 * @param keys 候选字段。
 * @returns 有限数值。
 */
function readNum(raw: CodeBuddyRawPack, keys: string[]): number | undefined {
	for (const key of keys) {
		const value = raw[key];
		const nested = typeof value === 'object' && value !== null ? (value as { precise?: unknown }).precise : value;
		const parsed = Number(nested);
		if (nested !== undefined && Number.isFinite(parsed)) return parsed;
	}
	return undefined;
}

/**
 * 解析秒、毫秒或日期字符串。
 * @author ddj 2026年08月03号
 * @param value 原始时间。
 * @returns 毫秒时间戳。
 */
function parseTime(value: unknown): number | undefined {
	if (typeof value === 'number' || /^\d+$/.test(String(value ?? ''))) {
		const number = Number(value);
		if (!Number.isFinite(number)) return undefined;
		return number < 10_000_000_000 ? number * 1000 : number;
	}
	if (typeof value !== 'string') return undefined;
	const parsed = Date.parse(value.replace(' ', 'T'));
	return Number.isFinite(parsed) ? parsed : undefined;
}
