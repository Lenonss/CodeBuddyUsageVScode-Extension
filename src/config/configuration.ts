import * as vscode from 'vscode';

/** CodeBuddy 独立扩展配置。 @author ddj 2026年08月03号 */
export interface CodeBuddyConfig {
	enabled: boolean;
	refreshSeconds: number;
	lowPercent: number;
	expiryHours: number;
	alertCooldown: number;
	detailLimit: number;
	updateEnabled: boolean;
	updateHours: number;
}

/**
 * 读取并约束 CodeBuddy 独立扩展配置。
 * @author ddj 2026年08月03号
 * @returns 当前生效配置。
 */
export function readConfig(): CodeBuddyConfig {
	const config = vscode.workspace.getConfiguration('codebuddyUsage');
	return {
		enabled: config.get('enabled', true),
		refreshSeconds: clamp(config.get('refreshSeconds', 300), 60, 3600),
		lowPercent: clamp(config.get('lowPercent', 20), 0, 100),
		expiryHours: clamp(config.get('expiryHours', 24), 1, 720),
		alertCooldown: clamp(config.get('alertCooldownMinutes', 360), 1, 10080),
		detailLimit: clamp(config.get('detailLimit', 50), 10, 100),
		updateEnabled: config.get('updateCheck.enabled', true),
		updateHours: clamp(config.get('updateCheck.intervalHours', 24), 1, 168)
	};
}

/**
 * 将数值限制在配置允许范围内。
 * @author ddj 2026年08月03号
 * @param value 原始值。
 * @param min 最小值。
 * @param max 最大值。
 * @returns 约束后的值。
 */
function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}
