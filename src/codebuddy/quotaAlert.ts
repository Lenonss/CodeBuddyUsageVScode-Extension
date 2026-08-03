import { CodeBuddyAlert, CodeBuddyPack, CodeBuddyQuota } from './codebuddyTypes';

const HOUR_MS = 60 * 60 * 1000;

/**
 * 按低余额和临期阈值生成可稳定去重的告警。
 * @author ddj 2026年08月03号
 * @param quota 标准化配额结果。
 * @param lowPercent 低余额百分比阈值。
 * @param expiryHours 临期小时阈值。
 * @param now 当前毫秒时间戳。
 * @returns 排序稳定的配额告警。
 */
export function getAlerts(
	quota: CodeBuddyQuota,
	lowPercent: number,
	expiryHours: number,
	now = Date.now()
): CodeBuddyAlert[] {
	const safePercent = Math.min(100, Math.max(0, lowPercent));
	const safeHours = Math.max(0, expiryHours);
	const alerts: CodeBuddyAlert[] = [];
	for (const pack of quota.packs) {
		if (pack.remainingPercent <= safePercent) {
			alerts.push(makeLowAlert(pack));
		}
		if (isExpiring(pack, safeHours, now)) {
			alerts.push(makeExpiry(pack, now));
		}
	}
	return alerts.sort((left, right) => left.key.localeCompare(right.key));
}

/**
 * 创建低余额告警。
 * @author ddj 2026年08月03号
 * @param pack 触发告警的配额包。
 * @returns 低余额告警。
 */
function makeLowAlert(pack: CodeBuddyPack): CodeBuddyAlert {
	const value = roundValue(pack.remainingPercent);
	return {
		key: `${pack.key}:low`,
		kind: 'low',
		packKey: pack.key,
		value,
		message: `${pack.name} remaining quota is ${value}%`
	};
}

/**
 * 判断套餐是否进入临期窗口。
 * @author ddj 2026年08月03号
 * @param pack 待判断配额包。
 * @param expiryHours 临期小时阈值。
 * @param now 当前毫秒时间戳。
 * @returns 是否临期且尚未过期。
 */
function isExpiring(pack: CodeBuddyPack, expiryHours: number, now: number): boolean {
	if (pack.endTime === undefined) {
		return false;
	}
	const remainingMs = pack.endTime - now;
	return remainingMs >= 0 && remainingMs <= expiryHours * HOUR_MS;
}

/**
 * 创建临期告警。
 * @author ddj 2026年08月03号
 * @param pack 触发告警的配额包。
 * @param now 当前毫秒时间戳。
 * @returns 临期告警。
 */
function makeExpiry(pack: CodeBuddyPack, now: number): CodeBuddyAlert {
	const value = Math.max(0, Math.ceil(((pack.endTime ?? now) - now) / HOUR_MS));
	return {
		key: `${pack.key}:expiring`,
		kind: 'expiring',
		packKey: pack.key,
		value,
		message: `${pack.name} expires in ${value} hour${value === 1 ? '' : 's'}`
	};
}

/**
 * 将告警百分比收敛到两位小数。
 * @author ddj 2026年08月03号
 * @param value 原始百分比。
 * @returns 稳定显示的百分比。
 */
function roundValue(value: number): number {
	return Math.round(value * 100) / 100;
}
