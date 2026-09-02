import * as vscode from 'vscode';
import { CodeBuddySnapshot } from '../codebuddy/codebuddyTypes';

export type CodeBuddyAction = 'login' | 'refresh' | 'logout' | 'cancel';
export type CodeBuddyHandler = (action: CodeBuddyAction) => void | Promise<void>;

export class CodeBuddyPanel implements vscode.Disposable {
	private panel?: vscode.WebviewPanel;
	private latest?: CodeBuddySnapshot;
	private busy = false;

	/**
	 * @author ddj 2026年08月03号
	 * @description 创建独立 CodeBuddy 配额面板控制器。
	 * @param onAction 处理登录、刷新、退出和取消动作的回调。
	 */
	public constructor(private readonly onAction: CodeBuddyHandler) {}

	/**
	 * @author ddj 2026年08月03号
	 * @description 打开或聚焦 CodeBuddy 面板，并可同步初始快照。
	 * @param initial 可选的脱敏初始快照。
	 */
	public show(initial?: CodeBuddySnapshot): void {
		this.latest = initial ?? this.latest;
		if (this.panel) {
			this.panel.reveal(vscode.ViewColumn.One);
			this.postState();
			return;
		}
		this.panel = vscode.window.createWebviewPanel('codebuddyUsage.quota', 'CodeBuddy 配额', vscode.ViewColumn.One, {
			enableScripts: true,
			retainContextWhenHidden: true,
			localResourceRoots: []
		});
		this.panel.webview.html = this.getHtml();
		this.panel.webview.onDidReceiveMessage(message => void this.recvMessage(message));
		this.panel.onDidDispose(() => { this.panel = undefined; });
		this.postState();
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 更新面板使用的脱敏状态与配额快照。
	 * @param snapshot CodeBuddy 脱敏快照。
	 */
	public update(snapshot: CodeBuddySnapshot): void {
		this.latest = snapshot;
		this.postState();
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 更新面板忙碌状态。
	 * @param busy 是否正在执行动作。
	 */
	public setBusy(busy: boolean): void {
		this.busy = busy;
		this.postState();
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 向面板展示安全错误摘要。
	 * @param message 不包含凭据的错误摘要。
	 */
	public showError(message: string): void {
		void this.panel?.webview.postMessage({ type: 'error', message });
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 释放 WebviewPanel 资源。
	 */
	public dispose(): void {
		this.panel?.dispose();
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 校验 Webview 消息并分派允许的动作。
	 * @param message Webview 发送的未知消息。
	 */
	private async recvMessage(message: unknown): Promise<void> {
		if (this.busy || typeof message !== 'object' || message === null) return;
		const action = (message as { action?: unknown }).action;
		if (!this.isAction(action)) return;
		this.busy = true;
		this.postState();
		try {
			await this.onAction(action);
		} catch (error) {
			this.showError(error instanceof Error ? error.message : 'CodeBuddy 操作失败');
		} finally {
			this.busy = false;
			this.postState();
		}
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 判断消息动作是否位于白名单。
	 * @param value 待检查动作。
	 * @returns 是否为允许动作。
	 */
	private isAction(value: unknown): value is CodeBuddyAction {
		return value === 'login' || value === 'refresh' || value === 'logout' || value === 'cancel';
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 将快照和忙碌状态发送到已打开面板。
	 */
	private postState(): void {
		if (!this.panel) return;
		void this.panel.webview.postMessage({ type: 'state', snapshot: this.latest, busy: this.busy });
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 构造具有严格 CSP 的本地 Webview 文档。
	 * @returns 完整 HTML 文档。
	 */
	private getHtml(): string {
		const nonce = this.getNonce();
		return `<!doctype html><html lang="zh-CN"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<title>CodeBuddy 配额</title><style nonce="${nonce}">${this.getStyles()}</style></head>
<body><main><header><div><span class="eyebrow">CodeBuddy</span><h1>配额包</h1><p id="status">等待状态…</p></div>
<div class="actions"><button id="refresh">刷新</button><button id="cancel" class="secondary">取消</button></div></header>
<section id="account" class="card"></section><section><h2>配额包</h2><div id="packages" class="grid"></div></section>
<div id="error" role="alert"></div><footer><button id="login">登录</button><button id="logout" class="secondary">退出登录</button></footer>
</main><script nonce="${nonce}">${this.getScript()}</script></body></html>`;
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 提供仅使用 VS Code 主题变量的面板样式。
	 * @returns 内联样式文本。
	 */
	private getStyles(): string {
		return `:root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;color:var(--vscode-foreground);background:var(--vscode-editor-background);font-family:var(--vscode-font-family)}main{max-width:900px;margin:auto;padding:28px 24px}header,footer{display:flex;justify-content:space-between;align-items:center;gap:16px}h1{margin:4px 0;font-size:24px}h2{font-size:15px;margin:24px 0 12px}.eyebrow{color:var(--vscode-textLink-foreground);font-size:11px;text-transform:uppercase;letter-spacing:.12em}p,.muted{color:var(--vscode-descriptionForeground)}.actions{display:flex;gap:8px}.card{padding:16px;border:1px solid var(--vscode-panel-border);border-radius:8px;background:var(--vscode-editorWidget-background);transition:border-color .18s ease,transform .18s ease}.card:hover{transform:translateY(-1px)}.card.ok{border-color:var(--vscode-charts-green)}.card.warn{border-color:var(--vscode-charts-yellow)}.card.danger{border-color:var(--vscode-charts-red)}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.name{font-weight:600}.quota{font-size:24px;margin:12px 0}.daily{margin-top:10px;font-weight:600;color:var(--vscode-charts-green)}.daily.exhausted{color:var(--vscode-charts-red)}.daily .muted{font-weight:400;font-size:12px}.bar{height:6px;overflow:hidden;border-radius:4px;background:var(--vscode-progressBar-background)}.bar i{display:block;height:100%;background:var(--vscode-charts-green)}button{border:0;border-radius:4px;padding:7px 13px;color:var(--vscode-button-foreground);background:var(--vscode-button-background);cursor:pointer}button.secondary{color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground)}button:disabled{opacity:.55;cursor:default}#error{min-height:20px;margin:14px 0;color:var(--vscode-errorForeground)}footer{justify-content:flex-end}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.metric strong{display:block;font-size:22px;margin-top:5px}.chart{min-height:210px;padding:10px}.chart svg{width:100%;height:190px;overflow:visible}.axis{stroke:var(--vscode-panel-border);stroke-width:1}.area{fill:var(--vscode-charts-blue);opacity:.14}.line{fill:none;stroke:var(--vscode-charts-blue);stroke-width:2}.dot{fill:var(--vscode-charts-blue)}.table{padding:0;overflow:auto}.table-row{display:grid;grid-template-columns:150px 90px 1fr 120px 80px;gap:10px;padding:9px 12px;border-bottom:1px solid var(--vscode-panel-border);align-items:center}.table-row:last-child{border:0}.table-head{font-weight:600;background:var(--vscode-sideBarSectionHeader-background)}@media(max-width:700px){.metrics{grid-template-columns:repeat(2,1fr)}.table-row{grid-template-columns:125px 70px minmax(120px,1fr)}.optional{display:none}}@media(max-width:560px){header{align-items:flex-start;flex-direction:column}}`;
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 提供无外部依赖的安全渲染脚本。
	 * @returns 内联脚本文本。
	 */
	private getScript(): string {
		return `const vscode=acquireVsCodeApi(),byId=id=>document.getElementById(id),esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const record=value=>value&&typeof value==='object'?value:{};const signed=data=>data.authenticated===true||data.signedIn===true||data.status==='authenticated';
const time=value=>value?new Date(Number(value)).toLocaleString():'时间未知';const fmt=value=>{const n=Number(value);if(!Number.isFinite(n))return'0';return Number.isInteger(n)?String(n):n.toFixed(2).replace(/\.?0+$/,'')};function draw(data,busy){data=record(data);const account=record(data.account||data.user),summary=record(data.summary||data.quota);const ok=signed(data);byId('status').textContent=busy?'正在处理…':data.error||ok?'已登录':'未登录';const daily=record(data.daily),dailyHtml=daily.total>0?('<div class="daily'+(daily.remaining<=0?' exhausted':'')+'">'+(daily.remaining<=0?'今日余额耗尽':'今日可用 '+fmt(daily.remaining))+'<span class="muted"> · 今日配额 '+fmt(daily.total)+'</span></div>'):'';byId('account').innerHTML='<div class="name">'+esc(account.displayName||account.maskedEmail||(ok?'CodeBuddy 用户':'请先登录'))+'</div><div class="muted">'+esc(data.error||account.maskedEmail||account.plan||'凭据仅保存在 VS Code 安全存储中')+'</div>'+dailyHtml;const list=Array.isArray(data.packages)?data.packages:Array.isArray(data.quotas)?data.quotas:summary.packages||[];byId('packages').innerHTML=list.length?list.map(item=>{item=record(item);const pct=Math.max(0,Math.min(100,Number(item.remainingPercent??item.percent??0))),kind=item.kind==='cycle'?'周期额度 · 下次重置':item.kind==='gift'?'赠送额度 · 最终过期':'配额 · 有效时间',tone=pct<=10?'danger':pct<=20?'warn':'ok';return '<article class="card '+tone+'"><div class="muted">'+kind+'</div><div class="name">'+esc(item.name||item.title||'配额')+'</div><div class="quota">'+esc(Math.round(pct))+'%</div><div class="bar"><i style="width:'+pct+'%"></i></div><p>已用 '+esc(item.used??0)+' / '+esc(item.total??0)+'</p><p>'+esc(time(item.endTime||item.expiresAt||item.resetAt))+'</p></article>'}).join(''):'<p class="muted">暂无可展示的配额包</p>';['login','refresh','logout'].forEach(id=>byId(id).disabled=busy);byId('cancel').disabled=!busy;byId('login').hidden=ok;byId('logout').hidden=!ok;}
['login','refresh','logout','cancel'].forEach(action=>byId(action).onclick=()=>vscode.postMessage({action}));window.addEventListener('message',event=>{const msg=record(event.data);if(msg.type==='state'){byId('error').textContent='';draw(msg.snapshot,msg.busy)}if(msg.type==='error')byId('error').textContent=String(msg.message||'操作失败')});`;
	}

	/**
	 * @author ddj 2026年08月03号
	 * @description 生成用于 CSP 的随机 nonce。
	 * @returns 十六进制随机 nonce。
	 */
	private getNonce(): string {
		return [...crypto.getRandomValues(new Uint8Array(16))]
			.map(value => value.toString(16).padStart(2, '0')).join('');
	}
}
