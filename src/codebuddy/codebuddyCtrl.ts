import * as vscode from 'vscode';
import { CodeBuddyAuth } from './codebuddyAuth';
import { makeDailyBudget } from './dailyBudget';
import { getAlerts } from './quotaAlert';
import { parseQuota } from './quotaParser';
import { sumQuota } from './quotaSummary';
import { CodeBuddySnapshot, CodeBuddyUsage, CodeBuddyUsageInfo, UsageViewState } from './codebuddyTypes';
import { parseRecords, parseUsage } from './usageParser';
import { getRange, makeQuery, UsageRange } from './usageRange';
import { makeUsageStats } from './usageStats';
import { CodeBuddyConfig } from '../config/configuration';
import { CodeBuddyStatus } from '../statusBar/codebuddyStatus';
import { CodeBuddyAction, CodeBuddyPanel } from '../webview/codebuddyPanel';
import { UsageAction, UsagePanel } from '../webview/usagePanel';

const ALERT_KEY = 'codebuddyUsage.alerts';

/** 独立编排 CodeBuddy 生命周期、配额刷新和提醒。 */
export class CodeBuddyCtrl implements vscode.Disposable {
	private timer?: NodeJS.Timeout;
	private refreshTask?: Promise<void>;
	private usageTask?: Promise<void>;
	private usageAbort?: AbortController;
	private range: UsageRange = '7d';
	private page = 1;
	private pageSize = 50;
	private snapshot: CodeBuddySnapshot;
	private readonly listeners = new Set<(snapshot: CodeBuddySnapshot) => void>();

	/**
	 * 创建独立 CodeBuddy 控制器。
	 * @author ddj 2026年08月03号
	 * @param auth 认证服务。
	 * @param status 独立状态栏。
	 * @param panel 独立配额面板。
	 * @param state 扩展全局状态。
	 * @param getConfig 配置读取函数。
	 */
	public constructor(
		private readonly auth: CodeBuddyAuth,
		private readonly status: CodeBuddyStatus,
		private readonly panel: CodeBuddyPanel,
		private readonly usagePanel: UsagePanel,
		private readonly state: vscode.Memento,
		private readonly getConfig: () => CodeBuddyConfig
	) {
		this.snapshot = { authenticated: false, status: 'signedOut', packages: [] };
	}

	/**
	 * 启动登录状态恢复和后台刷新。
	 * @author ddj 2026年08月03号
	 */
	public async start(): Promise<void> {
		try {
			const session = await this.auth.getSession();
			this.snapshot = session ? this.makeSnap('authenticated') : this.makeSnap('signedOut');
			this.publish();
			this.resetTimer();
			if (session && this.getConfig().enabled) await this.refresh();
		} catch (error) {
			const message = error instanceof Error ? error.message : 'CodeBuddy 初始化失败';
			this.snapshot = { ...this.makeSnap('error'), error: message };
			this.publish();
			this.resetTimer();
		}
	}

	/**
	 * 打开独立配额面板。
	 * @author ddj 2026年08月03号
	 */
	public open(): void {
		this.panel.show(this.snapshot);
	}

	/** @author ddj 2026年08月03号 @description 打开并查询用量分析。 */
	public openUsage(): void {
		this.usagePanel.show(this.snapshot);
		void this.loadUsage();
	}

	/**
	 * 订阅脱敏快照更新。
	 * @author ddj 2026年08月03号
	 * @param listener 快照回调。
	 * @returns 可释放订阅。
	 */
	public subscribe(listener: (snapshot: CodeBuddySnapshot) => void): vscode.Disposable {
		this.listeners.add(listener);
		listener(this.snapshot);
		return { dispose: () => this.listeners.delete(listener) };
	}

	/**
	 * 执行浏览器授权并刷新配额。
	 * @author ddj 2026年08月03号
	 */
	public async login(): Promise<void> {
		this.panel.setBusy(true);
		try {
			await this.auth.login({ onAuthUrl: async url => { await vscode.env.openExternal(vscode.Uri.parse(url)); } });
			this.snapshot = this.makeSnap('authenticated');
			await this.refresh();
		} finally {
			this.panel.setBusy(false);
		}
	}

	/**
	 * 共享进行中的配额刷新任务。
	 * @author ddj 2026年08月03号
	 */
	public refresh(): Promise<void> {
		if (!this.refreshTask) this.refreshTask = this.runRefresh().finally(() => { this.refreshTask = undefined; });
		return this.refreshTask;
	}

	/**
	 * 清除 CodeBuddy 凭据和缓存。
	 * @author ddj 2026年08月03号
	 */
	public async logout(): Promise<void> {
		await this.auth.logout();
		this.snapshot = this.makeSnap('signedOut');
		this.publish();
	}

	/**
	 * 取消当前授权或刷新请求。
	 * @author ddj 2026年08月03号
	 */
	public cancel(): void {
		this.auth.cancel();
	}

	/**
	 * 响应 Webview 动作。
	 * @author ddj 2026年08月03号
	 * @param action 允许的面板动作。
	 */
	public async handle(action: CodeBuddyAction): Promise<void> {
		if (action === 'login') await this.login();
		if (action === 'refresh') await this.refresh();
		if (action === 'logout') await this.logout();
		if (action === 'cancel') this.cancel();
	}

	/**
	 * 响应用量范围和分页动作。
	 * @author ddj 2026年08月03号
	 * @param action 已校验的用量动作。
	 */
	public async usageAction(action: UsageAction): Promise<void> {
		if (action.action === 'range') { this.range = action.range; this.page = 1; }
		if (action.action === 'page') this.page = action.page;
		if (action.action === 'size') { this.pageSize = action.pageSize; this.page = 1; }
		await this.loadUsage();
	}

	/**
	 * 配置变化后重建定时器。
	 * @author ddj 2026年08月03号
	 */
	public configChanged(): void {
		this.resetTimer();
		if (this.getConfig().enabled) void this.refresh();
	}

	/**
	 * 释放后台任务和展示资源。
	 * @author ddj 2026年08月03号
	 */
	public dispose(): void {
		if (this.timer) clearInterval(this.timer);
		this.auth.cancel();
		this.listeners.clear();
		this.usageAbort?.abort();
		this.status.dispose();
		this.panel.dispose();
		this.usagePanel.dispose();
	}

	/**
	 * 执行单次 Billing 请求和解析。
	 * @author ddj 2026年08月03号
	 */
	private async runRefresh(): Promise<void> {
		if (!this.getConfig().enabled || !await this.auth.getSession()) return;
		this.status.showLoading();
		const [billing, usage] = await Promise.allSettled([
			this.auth.getBilling(), this.auth.getUsage(this.usageQuery())
		]);
		if (billing.status === 'rejected') {
			this.failRefresh(billing.reason);
			return;
		}
		const quota = parseQuota(billing.value);
		const summary = sumQuota(quota);
		const usageInfo = this.readUsage(usage);
		const daily = makeDailyBudget(quota, usageInfo.todayUsed, quota.updatedAt);
		const alerts = getAlerts(quota, this.getConfig().lowPercent, this.getConfig().expiryHours);
		this.snapshot = {
			...this.makeSnap('authenticated'), packages: quota.packs, summary, daily,
			usage: usageInfo, updatedAt: quota.updatedAt
		};
		this.publish();
		await this.notify(alerts);
	}

	/**
	 * 生成后台状态栏所需七日用量查询。
	 * @author ddj 2026年08月03号
	 * @returns 服务端明细查询参数。
	 */
	private usageQuery() {
		return makeQuery(getRange('7d'), 1, 100);
	}

	/** @author ddj 2026年08月03号 @description 共享独立用量查询任务。 */
	private loadUsage(): Promise<void> {
		this.usageAbort?.abort();
		this.usageAbort = new AbortController();
		const signal = this.usageAbort.signal;
		this.usageTask = this.runUsage(signal).finally(() => {
			if (this.usageAbort?.signal === signal) this.usageTask = undefined;
		});
		return this.usageTask;
	}

	/** @author ddj 2026年08月03号 @description 查询当前页并聚合选择范围。 */
	private async runUsage(signal: AbortSignal): Promise<void> {
		if (!await this.auth.getSession()) return;
		const range = getRange(this.range);
		this.setUsage({ ...this.emptyUsage(range.label), loading: true });
		try {
			const first = await this.auth.getUsage(makeQuery(range, this.page, this.pageSize), { signal });
			const total = Math.max(0, Number(first.total) || 0);
			const totalPages = Math.max(1, Math.ceil(total / this.pageSize));
			if (this.page > totalPages) { this.page = totalPages; return this.runUsage(signal); }
			const all = await this.fetchAll(range.key, total, signal);
			const stats = makeUsageStats(all.records, range.grain);
			stats.details = parseRecords(first);
			stats.truncated = !all.complete;
			this.setUsage({ range: range.key, rangeLabel: range.label, stats, pager: { page: this.page, pageSize: this.pageSize, total, totalPages }, loading: false, complete: all.complete });
		} catch (error) {
			if (signal.aborted) return;
			const message = error instanceof Error ? error.message : '用量查询失败';
			this.setUsage({ ...this.emptyUsage(range.label), loading: false, error: message });
		}
	}

	/** @author ddj 2026年08月03号 @description 分批读取范围统计记录。 */
	private async fetchAll(rangeKey: UsageRange, total: number, signal: AbortSignal): Promise<{ records: CodeBuddyUsage[]; complete: boolean }> {
		const range = getRange(rangeKey);
		const size = 100;
		const totalPages = Math.ceil(total / size);
		const maxPages = Math.min(totalPages, 20);
		const records: CodeBuddyUsage[] = [];
		for (let page = 1; page <= maxPages; page += 4) {
			const pages = Array.from({ length: Math.min(4, maxPages - page + 1) }, (_, index) => page + index);
			const results = await Promise.all(pages.map(value => this.auth.getUsage(makeQuery(range, value, size), { signal })));
			for (const result of results) records.push(...parseRecords(result));
		}
		const unique = new Map(records.map(record => [record.requestId, record]));
		return { records: [...unique.values()].sort((a, b) => b.requestTime - a.requestTime), complete: totalPages <= maxPages };
	}

	/** @author ddj 2026年08月03号 @description 发布独立用量状态。 */
	private setUsage(view: UsageViewState): void {
		this.snapshot = { ...this.snapshot, usageView: view };
		this.publish();
	}

	/** @author ddj 2026年08月03号 @description 生成用量空状态。 */
	private emptyUsage(label: string): UsageViewState {
		return { range: this.range, rangeLabel: label, stats: makeUsageStats([]), pager: { page: this.page, pageSize: this.pageSize, total: 0, totalPages: 1 }, loading: false, complete: true };
	}

	/**
	 * 读取消费明细结果并进行独立降级。
	 * @author ddj 2026年08月03号
	 * @param result 并行明细请求结果。
	 * @returns 可展示的真实消费明细状态。
	 */
	private readUsage(result: PromiseSettledResult<Awaited<ReturnType<CodeBuddyAuth['getUsage']>>>): CodeBuddyUsageInfo {
		if (result.status === 'fulfilled') return parseUsage(result.value);
		const error = result.reason instanceof Error ? result.reason.message : '消费明细不可用';
		return { todayUsed: 0, recent: [], available: false, error };
	}

	/**
	 * 保留旧快照并发布余额刷新失败。
	 * @author ddj 2026年08月03号
	 * @param error 原始刷新错误。
	 */
	private failRefresh(error: unknown): void {
		const message = error instanceof Error ? error.message : 'CodeBuddy 配额刷新失败';
		this.snapshot = { ...this.snapshot, status: 'error', error: message };
		this.publish();
	}

	/**
	 * 格式化本地查询时间。
	 * @author ddj 2026年08月03号
	 * @param date 待格式化时间。
	 * @returns yyyy-MM-dd HH:mm:ss。
	 */
	private localTime(date: Date): string {
		const pad = (value: number): string => String(value).padStart(2, '0');
		return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
			+ `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
	}

	/**
	 * 创建不包含凭据的展示快照。
	 * @author ddj 2026年08月03号
	 * @param status 展示状态。
	 * @returns 脱敏快照。
	 */
	private makeSnap(status: CodeBuddySnapshot['status']): CodeBuddySnapshot {
		const auth = this.auth.getStatus();
		const account = auth.state === 'signedIn' ? auth.account : undefined;
		return { authenticated: status === 'authenticated', status, account: { displayName: account?.nickname ?? account?.uid }, packages: [] };
	}

	/**
	 * 同步状态栏与面板。
	 * @author ddj 2026年08月03号
	 */
	private publish(): void {
		const auth = this.snapshot.authenticated
			? { state: 'signedIn' as const, refreshing: false as const }
			: this.snapshot.status === 'error'
				? { state: 'error' as const, refreshing: false as const, error: this.snapshot.error ?? 'CodeBuddy 操作失败' }
				: { state: 'signedOut' as const, refreshing: false as const };
		this.status.update({
			auth, quota: { packs: this.snapshot.packages, updatedAt: this.snapshot.updatedAt ?? 0 },
			summary: this.snapshot.summary, daily: this.snapshot.daily, usage: this.snapshot.usage
		});
		this.panel.update(this.snapshot);
		this.usagePanel.update(this.snapshot);
		for (const listener of this.listeners) listener(this.snapshot);
	}

	/**
	 * 重建独立 CodeBuddy 刷新定时器。
	 * @author ddj 2026年08月03号
	 */
	private resetTimer(): void {
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
		const config = this.getConfig();
		if (config.enabled) this.timer = setInterval(() => void this.refresh(), config.refreshSeconds * 1000);
	}

	/**
	 * 按稳定键和冷却期发送告警。
	 * @author ddj 2026年08月03号
	 * @param alerts 当前告警。
	 */
	private async notify(alerts: ReturnType<typeof getAlerts>): Promise<void> {
		const history = this.state.get<Record<string, number>>(ALERT_KEY, {});
		const now = Date.now();
		const cooldown = this.getConfig().alertCooldown * 60_000;
		for (const alert of alerts) {
			if (now - (history[alert.key] ?? 0) < cooldown) continue;
			history[alert.key] = now;
			void vscode.window.showWarningMessage(`CodeBuddy：${alert.message}`);
		}
		await this.state.update(ALERT_KEY, history);
	}
}
