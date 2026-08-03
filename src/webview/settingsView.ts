import * as vscode from 'vscode';
import { CodeBuddySnapshot } from '../codebuddy/codebuddyTypes';
import { CodeBuddyConfig } from '../config/configuration';
import { UpdateInfo } from '../update/extensionUpdater';
import { CodeBuddyAction } from './codebuddyPanel';
import { webviewTheme } from './webviewTheme';

export type SideAction = CodeBuddyAction | 'openUsage' | 'openQuota' | 'checkUpdate' | 'installUpdate';
export type SideHandler = (action: SideAction) => void | Promise<void>;

export class SettingsView implements vscode.WebviewViewProvider, vscode.Disposable {
	public static readonly viewType = 'codebuddyUsage.settings';
	private view?: vscode.WebviewView;
	private snapshot?: CodeBuddySnapshot;
	private updateInfo?: UpdateInfo;

	/**
	 * 创建侧边栏设置视图。
	 * @author ddj 2026年08月03号
	 * @param onAction 快捷操作处理器。
	 * @param getConfig 配置读取器。
	 */
	public constructor(
		private readonly onAction: SideHandler,
		private readonly getConfig: () => CodeBuddyConfig
	) {}

	/** @author ddj 2026年08月03号 @description 初始化 Webview View。 */
	public resolveWebviewView(view: vscode.WebviewView): void {
		this.view = view;
		view.webview.options = { enableScripts: true, localResourceRoots: [] };
		view.webview.html = this.getHtml(view.webview);
		view.webview.onDidReceiveMessage(message => void this.recvMessage(message));
		this.postState();
	}

	/** @author ddj 2026年08月03号 @description 更新 CodeBuddy 快照。 */
	public update(snapshot: CodeBuddySnapshot): void {
		this.snapshot = snapshot;
		this.postState();
	}

	/** @author ddj 2026年08月03号 @description 更新扩展升级状态。 */
	public setUpdate(info: UpdateInfo): void {
		this.updateInfo = info;
		this.postState();
	}

	/** @author ddj 2026年08月03号 @description 释放视图引用。 */
	public dispose(): void { this.view = undefined; }

	/** @author ddj 2026年08月03号 @description 校验并处理侧边栏消息。 */
	private async recvMessage(message: unknown): Promise<void> {
		if (!message || typeof message !== 'object') return;
		const data = message as { action?: unknown; key?: unknown; value?: unknown };
		if (data.action === 'save') {
			await this.saveConfig(data.key, data.value);
			return;
		}
		if (!isSideAction(data.action)) return;
		await this.onAction(data.action);
	}

	/** @author ddj 2026年08月03号 @description 保存白名单内全局设置。 */
	private async saveConfig(key: unknown, value: unknown): Promise<void> {
		const keys = new Set(['enabled', 'refreshSeconds', 'lowPercent', 'detailLimit', 'updateCheck.enabled', 'updateCheck.intervalHours']);
		if (typeof key !== 'string' || !keys.has(key)) return;
		const config = vscode.workspace.getConfiguration('codebuddyUsage');
		await config.update(key, value, vscode.ConfigurationTarget.Global);
		this.postState();
	}

	/** @author ddj 2026年08月03号 @description 推送脱敏状态和配置。 */
	private postState(): void {
		void this.view?.webview.postMessage({ type: 'state', snapshot: this.snapshot, config: this.getConfig(), update: this.updateInfo });
	}

	/** @author ddj 2026年08月03号 @description 构造侧边栏文档。 */
	private getHtml(webview: vscode.Webview): string {
		const nonce = makeNonce();
		return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'nonce-${nonce}';script-src 'nonce-${nonce}';"><style nonce="${nonce}">${webviewTheme()}${this.getStyles()}</style></head><body><main><header><div class="mark">CB</div><div><h1>CodeBuddy Usage</h1><div id="status" class="muted">等待状态…</div></div></header><nav><button data-tab="state">状态</button><button data-tab="refresh">刷新</button><button data-tab="display">显示</button><button data-tab="update">更新</button></nav><section id="state" class="tab"><div class="card grid"><div class="row"><span>今日消耗</span><strong id="used">--</strong></div><div class="row"><span>剩余积分</span><strong id="remain">--</strong></div><div id="updated" class="muted">尚未刷新</div></div><div class="actions"><button data-action="login" data-auth="login">登录</button><button data-action="refresh" data-auth="logout">刷新</button><button data-action="openUsage" class="secondary">用量分析</button><button data-action="openQuota" class="secondary">配额包</button><button data-action="logout" data-auth="logout" class="secondary">退出</button></div></section><section id="refresh" class="tab"><label>启用自动刷新<select data-key="enabled"><option value="true">启用</option><option value="false">停用</option></select></label><label>刷新间隔（秒）<input data-key="refreshSeconds" type="number" min="60" max="3600"></label><label>余额提醒阈值（%）<input data-key="lowPercent" type="number" min="0" max="100"></label></section><section id="display" class="tab"><label>详情展示条数<input data-key="detailLimit" type="number" min="10" max="100"></label><p class="muted">趋势图按小时聚合，与当前详情统计口径一致。</p></section><section id="update" class="tab"><div class="card"><strong id="updateText">尚未检查更新</strong><p id="versions" class="muted"></p></div><label>自动检查<select data-key="updateCheck.enabled"><option value="true">启用</option><option value="false">停用</option></select></label><label>检查间隔（小时）<input data-key="updateCheck.intervalHours" type="number" min="1" max="168"></label><div class="actions"><button data-action="checkUpdate">检查更新</button><button data-action="installUpdate" id="install">安装更新</button></div></section></main><script nonce="${nonce}">${this.getScript()}</script></body></html>`;
	}

	/** @author ddj 2026年08月03号 @description 提供侧边栏专用样式。 */
	private getStyles(): string {
		return `main{padding:14px}.mark{display:grid;place-items:center;width:34px;height:34px;border-radius:9px;color:white;font-weight:700;background:linear-gradient(135deg,#007acc,#75beff);box-shadow:0 6px 18px #007acc44}header{display:flex;gap:10px;align-items:center;margin-bottom:14px}h1{font-size:15px;margin:0 0 3px}nav{display:flex;gap:3px;overflow:auto;margin-bottom:12px;border-bottom:1px solid var(--vscode-panel-border)}nav button{padding:7px;background:transparent;color:var(--vscode-foreground);border-radius:4px 4px 0 0}nav button.active{color:var(--vscode-textLink-foreground);border-bottom:2px solid var(--vscode-focusBorder)}.tab{display:none;gap:10px}.tab.active{display:grid}.actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}label{display:block;margin:4px 0 10px}`;
	}

	/** @author ddj 2026年08月03号 @description 提供侧边栏安全交互脚本。 */
	private getScript(): string {
		return `const vscode=acquireVsCodeApi(),$=id=>document.getElementById(id),state=vscode.getState()||{},tabs=[...document.querySelectorAll('.tab')];function openTab(id){tabs.forEach(tab=>tab.classList.toggle('active',tab.id===id));document.querySelectorAll('nav button').forEach(btn=>btn.classList.toggle('active',btn.dataset.tab===id));vscode.setState({tab:id})}document.querySelectorAll('nav button').forEach(btn=>btn.onclick=()=>openTab(btn.dataset.tab));document.querySelectorAll('[data-action]').forEach(btn=>btn.onclick=()=>vscode.postMessage({action:btn.dataset.action}));document.querySelectorAll('[data-key]').forEach(input=>input.onchange=()=>vscode.postMessage({action:'save',key:input.dataset.key,value:input.tagName==='SELECT'?input.value==='true':Number(input.value)}));window.addEventListener('message',event=>{const msg=event.data||{},snap=msg.snapshot||{},usage=snap.usage||{},summary=snap.summary||{},config=msg.config||{},update=msg.update||{};$('status').textContent=snap.authenticated?'已登录':snap.error||'未登录';$('used').textContent=usage.available?Number(usage.todayUsed||0).toFixed(2):'--';$('remain').textContent=Number(summary.remaining||0).toFixed(2);$('updated').textContent=snap.updatedAt?'更新于 '+new Date(snap.updatedAt).toLocaleString():'尚未刷新';document.querySelectorAll('[data-auth]').forEach(btn=>{btn.hidden=snap.authenticated?btn.dataset.auth==='login':btn.dataset.auth!=='login'});document.querySelectorAll('[data-key]').forEach(input=>{const key=input.dataset.key,map={'updateCheck.enabled':config.updateEnabled,'updateCheck.intervalHours':config.updateHours};input.value=String(key in map?map[key]:config[key])});$('updateText').textContent=update.message||'尚未检查更新';$('versions').textContent='当前 '+(update.current||'--')+(update.latest?' · 最新 '+update.latest:'');$('install').disabled=update.state!=='available'||!update.downloadUrl});openTab(state.tab||'state');`;
	}
}

/** @author ddj 2026年08月03号 @description 校验侧边栏动作白名单。 */
function isSideAction(value: unknown): value is SideAction {
	return ['login', 'refresh', 'logout', 'cancel', 'openUsage', 'openQuota', 'checkUpdate', 'installUpdate'].includes(String(value));
}

/** @author ddj 2026年08月03号 @description 生成 CSP nonce。 */
function makeNonce(): string {
	return [...crypto.getRandomValues(new Uint8Array(16))].map(value => value.toString(16).padStart(2, '0')).join('');
}
