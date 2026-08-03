import * as vscode from 'vscode';
import { isNewer, normalizeVer, pickVsix } from './updateUtils';

const RELEASE_REPO = 'Lenonss/CodeBuddyUsageVScode-Extension';
const LATEST_URL = `https://api.github.com/repos/${RELEASE_REPO}/releases/latest`;
const LIST_URL = `https://api.github.com/repos/${RELEASE_REPO}/releases`;

export type UpdateState = 'idle' | 'checking' | 'available' | 'downloading' | 'installing' | 'installed' | 'error';

export interface UpdateInfo {
	state: UpdateState;
	current: string;
	latest?: string;
	message?: string;
	downloadUrl?: string;
}

interface GitHubAsset { name?: string; browser_download_url?: string }
interface GitHubRelease { tag_name?: string; html_url?: string; assets?: GitHubAsset[] }

export class ExtensionUpdater implements vscode.Disposable {
	private info: UpdateInfo;
	private task?: Promise<void>;
	private timer?: NodeJS.Timeout;
	private readonly listeners = new Set<(info: UpdateInfo) => void>();

	/**
	 * 创建扩展更新服务。
	 * @author ddj 2026年08月03号
	 * @param context 扩展上下文。
	 * @param getHours 获取自动检查间隔小时数。
	 */
	public constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly getHours: () => number
	) {
		this.info = { state: 'idle', current: String(context.extension.packageJSON.version ?? '0.0.0') };
	}

	/**
	 * 订阅更新状态。
	 * @author ddj 2026年08月03号
	 * @param listener 状态回调。
	 * @returns 可释放订阅。
	 */
	public subscribe(listener: (info: UpdateInfo) => void): vscode.Disposable {
		this.listeners.add(listener);
		listener(this.info);
		return { dispose: () => this.listeners.delete(listener) };
	}

	/**
	 * 启动后台更新检查。
	 * @author ddj 2026年08月03号
	 */
	public start(): void {
		this.resetTimer();
		if (this.getHours() > 0) void this.check(false);
	}

	/**
	 * 重建自动检查定时器。
	 * @author ddj 2026年08月03号
	 */
	public configChanged(): void {
		this.resetTimer();
	}

	/**
	 * 检查最新 GitHub Release。
	 * @author ddj 2026年08月03号
	 * @param manual 是否为手动检查。
	 */
	public async check(manual = true): Promise<void> {
		if (this.task) return this.task;
		this.task = this.runCheck(manual).finally(() => { this.task = undefined; });
		return this.task;
	}

	/**
	 * 下载并安装已发现的 VSIX。
	 * @author ddj 2026年08月03号
	 */
	public async install(): Promise<void> {
		if (this.task || !this.info.downloadUrl) return;
		this.task = this.runInstall().finally(() => { this.task = undefined; });
		return this.task;
	}

	/**
	 * 释放定时器。
	 * @author ddj 2026年08月03号
	 */
	public dispose(): void {
		if (this.timer) clearInterval(this.timer);
		this.listeners.clear();
	}

	/** @author ddj 2026年08月03号 @description 执行 Release 查询并兼容无 latest 场景。 */
	private async runCheck(manual: boolean): Promise<void> {
		this.publish({ state: 'checking', current: this.info.current, message: '正在检查更新…' });
		try {
			const release = await this.fetchRelease();
			if (!release) {
				this.publish({ state: 'idle', current: this.info.current, message: '仓库尚未发布版本' });
				if (manual) void vscode.window.showInformationMessage('CodeBuddy Usage 仓库尚未发布 Release 版本。');
				return;
			}
			const latest = release.tag;
			const asset = release.asset;
			if (!isNewer(latest, this.info.current)) {
				this.publish({ state: 'idle', current: this.info.current, latest, message: '当前已是最新版本' });
				if (manual) void vscode.window.showInformationMessage('CodeBuddy Usage 当前已是最新版本。');
				return;
			}
			this.publish({ state: 'available', current: this.info.current, latest, downloadUrl: asset, message: asset ? `发现新版本 ${latest}` : '新版本没有 VSIX 安装包' });
		} catch (error) {
			const message = error instanceof Error ? error.message : '检查更新失败';
			this.publish({ state: 'error', current: this.info.current, message });
			if (manual) void vscode.window.showErrorMessage(`CodeBuddy Usage 更新检查失败：${message}`);
		}
	}

	/** @author ddj 2026年08月03号 @description 拉取最新 Release 并在 latest 缺失时回退到列表首条。 */
	private async fetchRelease(): Promise<{ tag: string; asset?: string } | undefined> {
		const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'CodeBuddyUsage' };
		const latest = await fetch(LATEST_URL, { headers });
		if (latest.status === 404) return this.fetchFirstRelease(headers);
		if (!latest.ok) throw new Error(`GitHub 返回 ${latest.status}`);
		const release = await latest.json() as GitHubRelease;
		const asset = pickVsix(release.assets ?? []);
		return { tag: normalizeVer(release.tag_name ?? ''), asset: asset?.browser_download_url };
	}

	/** @author ddj 2026年08月03号 @description 在仓库无 latest 时回退到所有 Release 列表取首条。 */
	private async fetchFirstRelease(headers: Record<string, string>): Promise<{ tag: string; asset?: string } | undefined> {
		const list = await fetch(LIST_URL, { headers });
		if (list.status === 404) return undefined;
		if (!list.ok) throw new Error(`GitHub 返回 ${list.status}`);
		const releases = await list.json() as GitHubRelease[];
		for (const release of releases) {
			const asset = pickVsix(release.assets ?? []);
			if (asset) return { tag: normalizeVer(release.tag_name ?? ''), asset: asset.browser_download_url };
		}
		return undefined;
	}

	/** @author ddj 2026年08月03号 @description 下载并安装 VSIX。 */
	private async runInstall(): Promise<void> {
		const url = this.info.downloadUrl;
		if (!url) return;
		const uri = vscode.Uri.joinPath(this.context.globalStorageUri, 'update.vsix');
		try {
			this.publish({ ...this.info, state: 'downloading', message: '正在下载更新…' });
			const response = await fetch(url);
			if (!response.ok) throw new Error(`下载返回 ${response.status}`);
			await vscode.workspace.fs.createDirectory(this.context.globalStorageUri);
			await vscode.workspace.fs.writeFile(uri, new Uint8Array(await response.arrayBuffer()));
			this.publish({ ...this.info, state: 'installing', message: '正在安装更新…' });
			await vscode.commands.executeCommand('workbench.extensions.installExtension', uri);
			this.publish({ ...this.info, state: 'installed', message: '更新已安装，请重新加载窗口' });
			const choice = await vscode.window.showInformationMessage('CodeBuddy Usage 更新已安装。', '重新加载');
			if (choice === '重新加载') await vscode.commands.executeCommand('workbench.action.reloadWindow');
		} catch (error) {
			const message = error instanceof Error ? error.message : '安装更新失败';
			this.publish({ ...this.info, state: 'error', message });
			void vscode.window.showErrorMessage(`CodeBuddy Usage 更新失败：${message}`);
		} finally {
			try { await vscode.workspace.fs.delete(uri); } catch { /* 临时文件可能尚未创建。 */ }
		}
	}

	/** @author ddj 2026年08月03号 @description 发布不可变更新状态。 */
	private publish(info: UpdateInfo): void {
		this.info = info;
		for (const listener of this.listeners) listener(info);
	}

	/** @author ddj 2026年08月03号 @description 重建更新检查定时器。 */
	private resetTimer(): void {
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
		const hours = this.getHours();
		if (hours > 0) this.timer = setInterval(() => void this.check(false), hours * 3_600_000);
	}
}

