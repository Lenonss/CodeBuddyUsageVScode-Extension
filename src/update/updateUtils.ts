export interface ReleaseAsset {
	name?: string;
	browser_download_url?: string;
}

/**
 * 规范化 GitHub Release 版本号。
 * @author ddj 2026年08月03号
 * @param version 原始版本文本。
 * @returns 移除 v 前缀后的版本号。
 */
export function normalizeVer(version: string): string {
	return version.trim().replace(/^v/i, '');
}

/**
 * 比较三段语义版本。
 * @author ddj 2026年08月03号
 * @param left 候选新版本。
 * @param right 当前版本。
 * @returns 候选版本是否更新。
 */
export function isNewer(left: string, right: string): boolean {
	const next = parseVer(left);
	const current = parseVer(right);
	for (let index = 0; index < 3; index += 1) {
		if (next[index] !== current[index]) return next[index] > current[index];
	}
	return false;
}

/**
 * 选择首个安全的 VSIX 资产。
 * @author ddj 2026年08月03号
 * @param assets Release 资产列表。
 * @returns 可下载 VSIX 资产。
 */
export function pickVsix(assets: ReleaseAsset[]): ReleaseAsset | undefined {
	return assets.find(asset => asset.name?.toLowerCase().endsWith('.vsix')
		&& asset.browser_download_url?.startsWith('https://'));
}

/** @author ddj 2026年08月03号 @description 解析三段版本号。 */
function parseVer(version: string): [number, number, number] {
	const values = normalizeVer(version).split('.').map(value => Number.parseInt(value, 10) || 0);
	return [values[0] ?? 0, values[1] ?? 0, values[2] ?? 0];
}
