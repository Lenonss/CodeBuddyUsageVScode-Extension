import * as vscode from 'vscode';
import {
	AuthStatus, CodeBuddyAlert, CodeBuddyQuota, CodeBuddySummary, CodeBuddyUsage, CodeBuddyUsageInfo, DailyBudget
} from '../codebuddy/codebuddyTypes';

export interface CodeBuddySnapshot {
	auth: AuthStatus;
	quota?: CodeBuddyQuota;
	summary?: CodeBuddySummary;
	daily?: DailyBudget;
	usage?: CodeBuddyUsageInfo;
	alerts?: CodeBuddyAlert[];
}

export interface CodeBuddyStatusOptions {
	openCommand: string;
	loginCommand: string;
	alignment?: vscode.StatusBarAlignment;
	priority?: number;
}

export class CodeBuddyStatus implements vscode.Disposable {
	private readonly item: vscode.StatusBarItem;

	/**
	 * @author ddj 2026年08月03号
	 * @description 创建独立 CodeBuddy 状态栏，并配置上层提供的命令入口。
	 * @param options 状态栏命令和布局选项。
	 */
	public constructor(private readonly options: CodeBuddyStatusOptions) {
		this.item = vscode.window.createStatusBarItem(
			'codebuddyUsage.quotaStatus',
			options.alignment ?? vscode.StatusBarAlignment.Left,
			options.priority ?? 100
		);
		this.item.name = 'CodeBuddy Quota';
		this.showWaiting();
		this.item.show();
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 使用脱敏状态与配额快照更新状态栏。
	 * @param snapshot CodeBuddy 脱敏快照。
	 */
	public update(snapshot: CodeBuddySnapshot): void {
		const signedIn = snapshot.auth.state === 'signedIn';
		this.item.command = signedIn ? this.options.openCommand : this.options.loginCommand;
		this.item.backgroundColor = this.getBackground(snapshot);
		this.item.text = signedIn ? this.getQuotaText(snapshot) : '$(account) CodeBuddy 登录';
		this.item.tooltip = this.getTooltip(snapshot, signedIn);
		this.item.show();
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 显示正在刷新状态，同时保留打开面板入口。
	 */
	public showLoading(): void {
		this.item.command = this.options.openCommand;
		this.item.text = '$(sync~spin) CodeBuddy';
		this.item.tooltip = '正在刷新 CodeBuddy 配额…';
		this.item.backgroundColor = undefined;
		this.item.show();
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 显示刷新错误，不在状态栏暴露敏感数据。
	 * @param message 可安全展示的错误摘要。
	 */
	public showError(message: string): void {
		this.item.command = this.options.openCommand;
		this.item.text = '$(warning) CodeBuddy';
		this.item.tooltip = message;
		this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
		this.item.show();
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 释放状态栏资源。
	 */
	public dispose(): void {
		this.item.dispose();
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 设置首次加载前的等待状态。
	 */
	private showWaiting(): void {
		this.item.command = this.options.openCommand;
		this.item.text = '$(hubot) CodeBuddy';
		this.item.tooltip = '打开 CodeBuddy 配额';
		this.item.backgroundColor = undefined;
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 生成紧凑的最紧急配额文本。
	 * @param snapshot CodeBuddy 脱敏快照。
	 * @returns 状态栏文本。
	 */
	private getQuotaText(snapshot: CodeBuddySnapshot): string {
		const remaining = this.formatNum(snapshot.summary?.remaining ?? 0);
		if (!snapshot.daily) {
			const today = snapshot.usage?.available ? this.formatNum(snapshot.usage.todayUsed) : '--';
			return `$(hubot) 今日 ${today}｜剩余 ${remaining}`;
		}
		const dailyText = snapshot.daily.remaining <= 0
			? '今日余额耗尽'
			: `今日可用 ${this.formatNum(snapshot.daily.remaining)}`;
		return `$(hubot) ${dailyText}｜剩余 ${remaining}`;
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 格式化积分数值并避免 NaN 与负数。
	 * @param value 原始积分数值。
	 * @returns 最多两位小数的安全文本。
	 */
	private formatNum(value: number): string {
		const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
		return Number.isInteger(safe) ? String(safe) : safe.toFixed(2).replace(/\.?0+$/, '');
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 根据认证错误和配额告警选择主题背景。
	 * @param snapshot CodeBuddy 脱敏快照。
	 * @returns 主题色或 undefined。
	 */
	private getBackground(snapshot: CodeBuddySnapshot): vscode.ThemeColor | undefined {
		if (snapshot.auth.state === 'error') return new vscode.ThemeColor('statusBarItem.errorBackground');
		return snapshot.alerts?.length ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 生成不包含令牌等秘密的状态栏提示。
	 * @param snapshot CodeBuddy 脱敏快照。
	 * @param signedIn 是否已登录。
	 * @returns 安全提示文本。
	 */
	private getTooltip(snapshot: CodeBuddySnapshot, signedIn: boolean): vscode.MarkdownString | string {
		if (!signedIn || snapshot.auth.state !== 'signedIn') return '登录 CodeBuddy 以查看配额';
		const tip = new vscode.MarkdownString();
		tip.appendMarkdown('**CodeBuddy 积分**  \n');
		tip.appendMarkdown(`今日消耗：**${this.formatNum(snapshot.usage?.todayUsed ?? 0)}**  \n`);
		if (snapshot.daily) {
			const exhausted = snapshot.daily.remaining <= 0 ? '（今日余额耗尽）' : '';
			tip.appendMarkdown(`今日可用：**${this.formatNum(snapshot.daily.remaining)}**${exhausted}  \n`);
			tip.appendMarkdown(`今日配额：**${this.formatNum(snapshot.daily.total)}**  \n`);
		}
		tip.appendMarkdown(`剩余可用：**${this.formatNum(snapshot.summary?.remaining ?? 0)}**  \n`);
		if (snapshot.quota?.updatedAt) {
			tip.appendMarkdown(`更新时间：${this.escapeText(new Date(snapshot.quota.updatedAt).toLocaleString())}\n\n`);
		}
		this.addRecords(tip, snapshot.usage);
		return tip;
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 向悬浮提示追加最近真实消费记录。
	 * @param tip 状态栏 Markdown 提示。
	 * @param usage 消费明细状态。
	 */
	private addRecords(tip: vscode.MarkdownString, usage?: CodeBuddyUsageInfo): void {
		tip.appendMarkdown('**最近消耗记录**  \n');
		if (!usage?.available) {
			tip.appendMarkdown(`消费明细不可用${usage?.error ? `：${this.escapeText(usage.error)}` : ''}`);
			return;
		}
		if (usage.recent.length === 0) {
			tip.appendMarkdown('今天暂无消费记录');
			return;
		}
		const rows = usage.recent.map(record => this.recordRow(record));
		tip.appendCodeblock(this.makeTable(rows));
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 格式化单条消费流水表格行。
	 * @param record 标准消费记录。
	 * @returns 时间、消耗、模型和客户端字段。
	 */
	private recordRow(record: CodeBuddyUsage): string[] {
		const time = new Date(record.requestTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
		return [time, `-${this.formatNum(record.credit)}`, record.model ?? '-', record.client ?? '-'];
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 生成带可见分割线的等宽文本表格。
	 * @param rows 消费记录字段。
	 * @returns Unicode 边框表格。
	 */
	private makeTable(rows: string[][]): string {
		const widths = [5, 6, 20, 12];
		const top = this.borderLine('┌', '┬', '┐', widths);
		const head = this.tableRow(['时间', '消耗', '模型', '客户端'], widths);
		const split = this.borderLine('├', '┼', '┤', widths);
		const body = rows.map(row => this.tableRow(row, widths)).join('\n');
		const bottom = this.borderLine('└', '┴', '┘', widths);
		return `${top}\n${head}\n${split}\n${body}\n${bottom}`;
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 生成文本表格横向边框。
	 * @param left 左侧连接符。
	 * @param middle 中间连接符。
	 * @param right 右侧连接符。
	 * @param widths 各列显示宽度。
	 * @returns 横向边框。
	 */
	private borderLine(left: string, middle: string, right: string, widths: number[]): string {
		return `${left}${widths.map(width => '─'.repeat(width + 2)).join(middle)}${right}`;
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 生成对齐后的文本表格行。
	 * @param values 各列文本。
	 * @param widths 各列显示宽度。
	 * @returns 表格内容行。
	 */
	private tableRow(values: string[], widths: number[]): string {
		const cells = values.map((value, index) => ` ${this.fitCell(value, widths[index])} `);
		return `│${cells.join('│')}│`;
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 截断或补齐单元格文本。
	 * @param value 原始文本。
	 * @param width 目标显示宽度。
	 * @returns 固定显示宽度文本。
	 */
	private fitCell(value: string, width: number): string {
		let result = '';
		let used = 0;
		for (const char of value) {
			const size = char.charCodeAt(0) > 255 ? 2 : 1;
			if (used + size > width) break;
			result += char;
			used += size;
		}
		return result + ' '.repeat(width - used);
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 转义 Markdown 控制字符。
	 * @param value 待展示文本。
	 * @returns 安全文本。
	 */
	private escapeText(value: string): string {
		return value.replace(/[\\`*_{}\[\]()#+\-.!|>]/g, '\\$&');
	}
}
