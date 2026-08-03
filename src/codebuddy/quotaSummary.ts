import { CodeBuddyPack, CodeBuddyQuota, CodeBuddySummary } from './codebuddyTypes';

/**
 * 汇总全部配额并选择最紧迫套餐。
 * @author ddj 2026年08月03号
 * @param quota 标准化配额结果。
 * @param now 当前毫秒时间戳，用于紧迫度比较。
 * @returns 配额摘要。
 */
export function sumQuota(quota: CodeBuddyQuota, now = Date.now()): CodeBuddySummary {
	let total = 0;
	let used = 0;
	let remaining = 0;
	let urgent: CodeBuddyPack | undefined;
	for (const pack of quota.packs) {
		if (pack.validUntil !== undefined && pack.validUntil < now) continue;
		total += pack.total;
		used += pack.used;
		remaining += pack.remaining;
		if (!urgent || isMoreUrgent(pack, urgent, now)) {
			urgent = pack;
		}
	}
	return { total, used, remaining, ...(urgent ? { urgent } : {}) };
}

/**
 * 比较两个套餐的紧迫程度。
 * @author ddj 2026年08月03号
 * @param candidate 候选套餐。
 * @param current 当前最紧迫套餐。
 * @param now 当前毫秒时间戳。
 * @returns 候选套餐是否更紧迫。
 */
function isMoreUrgent(candidate: CodeBuddyPack, current: CodeBuddyPack, now: number): boolean {
	const candidateScore = getUrgency(candidate, now);
	const currentScore = getUrgency(current, now);
	if (candidateScore !== currentScore) {
		return candidateScore < currentScore;
	}
	if (candidate.remainingPercent !== current.remainingPercent) {
		return candidate.remainingPercent < current.remainingPercent;
	}
	return candidate.key.localeCompare(current.key) < 0;
}

/**
 * 计算套餐紧迫度排序值。
 * @author ddj 2026年08月03号
 * @param pack 标准化配额包。
 * @param now 当前毫秒时间戳。
 * @returns 越小越紧迫的排序值。
 */
function getUrgency(pack: CodeBuddyPack, now: number): number {
	if (pack.endTime !== undefined) {
		return Math.max(0, pack.endTime - now);
	}
	return Number.POSITIVE_INFINITY;
}
