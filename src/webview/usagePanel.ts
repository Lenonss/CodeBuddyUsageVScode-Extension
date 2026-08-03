import * as vscode from 'vscode';
import { CodeBuddySnapshot } from '../codebuddy/codebuddyTypes';
import { UsageRange } from '../codebuddy/usageRange';
import { webviewTheme } from './webviewTheme';

export type UsageAction =
	| { action: 'refresh' }
	| { action: 'range'; range: UsageRange }
	| { action: 'page'; page: number }
	| { action: 'size'; pageSize: number };

export class UsagePanel implements vscode.Disposable {
	private panel?: vscode.WebviewPanel;
	private snapshot?: CodeBuddySnapshot;

	/**
	 * 创建独立用量分析面板。
	 * @author ddj 2026年08月03号
	 * @param onAction 用量查询动作处理器。
	 */
	public constructor(private readonly onAction: (action: UsageAction) => void | Promise<void>) {}

	/** @author ddj 2026年08月03号 @description 打开或聚焦用量分析面板。 */
	public show(snapshot: CodeBuddySnapshot): void {
		this.snapshot = snapshot;
		if (this.panel) { this.panel.reveal(vscode.ViewColumn.Active); this.postState(); return; }
		this.panel = vscode.window.createWebviewPanel('codebuddyUsage.usage', 'CodeBuddy 用量分析', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
		this.panel.webview.html = this.getHtml(this.panel.webview);
		this.panel.webview.onDidReceiveMessage(message => void this.recvMessage(message));
		this.panel.onDidDispose(() => { this.panel = undefined; });
		this.postState();
	}

	/** @author ddj 2026年08月03号 @description 更新脱敏用量状态。 */
	public update(snapshot: CodeBuddySnapshot): void { this.snapshot = snapshot; this.postState(); }

	/** @author ddj 2026年08月03号 @description 释放用量面板。 */
	public dispose(): void { this.panel?.dispose(); this.panel = undefined; }

	/** @author ddj 2026年08月03号 @description 校验用量面板消息。 */
	private async recvMessage(value: unknown): Promise<void> {
		if (!value || typeof value !== 'object') return;
		const message = value as Record<string, unknown>;
		if (message.action === 'refresh') return this.onAction({ action: 'refresh' });
		if (message.action === 'range' && isRange(message.range)) return this.onAction({ action: 'range', range: message.range });
		if (message.action === 'page' && isInt(message.page, 1, 100000)) return this.onAction({ action: 'page', page: message.page });
		if (message.action === 'size' && isInt(message.pageSize, 10, 100)) return this.onAction({ action: 'size', pageSize: message.pageSize });
	}

	/** @author ddj 2026年08月03号 @description 推送用量页面状态。 */
	private postState(): void { void this.panel?.webview.postMessage({ type: 'state', snapshot: this.snapshot }); }

	/** @author ddj 2026年08月03号 @description 构造用量分析文档。 */
	private getHtml(webview: vscode.Webview): string {
		const nonce = makeNonce();
		return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'nonce-${nonce}';script-src 'nonce-${nonce}';"><style nonce="${nonce}">${webviewTheme()}${this.getStyles()}</style></head><body><main><header><div><span class="eyebrow">CodeBuddy</span><h1>用量分析</h1><p id="status" class="muted">等待数据…</p></div><div class="tools"><select id="range"><option value="today">今日</option><option value="7d">近 7 天</option><option value="30d">近 30 天</option></select><button id="refresh">刷新</button></div></header><section id="metrics" class="metrics"></section><section><div class="section-title"><h2 id="trendTitle">消耗趋势</h2><span id="complete" class="muted"></span></div><div id="trend" class="chart card"></div></section><section><div class="section-title"><h2>消耗详情</h2><span id="total" class="muted"></span></div><div id="details" class="table card"></div><div class="pager"><button id="prev" class="secondary">上一页</button><span id="pageText">第 1 页</span><button id="next" class="secondary">下一页</button><select id="size"><option>10</option><option>20</option><option>50</option><option>100</option></select></div></section><div id="error" class="danger"></div></main><script nonce="${nonce}">${this.getScript()}</script></body></html>`;
	}

	/** @author ddj 2026年08月03号 @description 提供用量页面样式。 */
	private getStyles(): string {
		return `body{background:var(--vscode-editor-background)}main{max-width:1160px;margin:auto;padding:24px}header,.tools,.section-title,.pager{display:flex;align-items:center;justify-content:space-between;gap:10px}h1{font-size:22px;margin:3px 0}.eyebrow{color:var(--vscode-textLink-foreground);font-weight:600}.tools select,.pager select{width:auto;margin:0}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:20px 0}.metric strong{display:block;font-size:22px;margin-top:5px}.chart{height:250px;position:relative;padding:10px}.chart svg{width:100%;height:230px}.axis{stroke:var(--vscode-panel-border)}.area{fill:var(--vscode-charts-blue);opacity:.14}.line{fill:none;stroke:var(--vscode-charts-blue);stroke-width:2}.guide{stroke:var(--vscode-focusBorder);stroke-width:1;stroke-dasharray:4 3}.dot{fill:var(--vscode-charts-blue)}.tip{position:absolute;pointer-events:none;padding:8px 10px;border:1px solid var(--vscode-widget-border);border-radius:5px;background:var(--vscode-editorHoverWidget-background);box-shadow:0 4px 16px #0005;transform:translate(8px,-105%);white-space:nowrap}.table{padding:0;overflow:auto}.table-row{display:grid;grid-template-columns:160px 90px 1fr 130px 80px;gap:10px;padding:9px 12px;border-bottom:1px solid var(--vscode-panel-border)}.table-head{font-weight:600;background:var(--vscode-sideBarSectionHeader-background)}.pager{justify-content:flex-end;margin-top:10px}.pager select{max-width:80px}@media(max-width:720px){.metrics{grid-template-columns:repeat(2,1fr)}.table-row{grid-template-columns:130px 70px 1fr}.optional{display:none}}`;
	}

	/** @author ddj 2026年08月03号 @description 提供分页和趋势交互脚本。 */
	private getScript(): string {
		return `const vscode=acquireVsCodeApi(),$=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),num=v=>Number(v||0).toFixed(2),time=v=>new Date(Number(v)).toLocaleString();let current={page:1,totalPages:1};$('refresh').onclick=()=>vscode.postMessage({action:'refresh'});$('range').onchange=()=>vscode.postMessage({action:'range',range:$('range').value});$('prev').onclick=()=>vscode.postMessage({action:'page',page:current.page-1});$('next').onclick=()=>vscode.postMessage({action:'page',page:current.page+1});$('size').onchange=()=>vscode.postMessage({action:'size',pageSize:Number($('size').value)});window.addEventListener('message',event=>draw(event.data.snapshot||{}));function draw(snap){const view=snap.usageView||{},stats=view.stats||{},pager=view.pager||{},cache=stats.cache||{};current=pager;$('range').value=view.range||'7d';$('size').value=String(pager.pageSize||50);$('status').textContent=(snap.account?.displayName||'CodeBuddy')+(view.loading?' · 加载中…':snap.updatedAt?' · '+new Date(snap.updatedAt).toLocaleString():'');$('trendTitle').textContent=(view.rangeLabel||'所选范围')+'消耗趋势';$('complete').textContent=view.complete===false?'统计受限':'';$('metrics').innerHTML=[['范围消耗',num(stats.totalUsed)],['请求数',stats.count||0],['缓存命中率',cache.status==='available'?Math.round(cache.rate*100)+'%':'暂不可用'],['缓存样本',cache.status==='available'?(cache.samples||0):'--']].map(x=>'<article class="card metric"><span class="muted">'+esc(x[0])+'</span><strong>'+esc(x[1])+'</strong></article>').join('');drawTable(stats.details||[]);drawChart(stats.trend||[]);$('total').textContent='共 '+(pager.total||0)+' 条';$('pageText').textContent='第 '+(pager.page||1)+' / '+(pager.totalPages||1)+' 页';$('prev').disabled=view.loading||pager.page<=1;$('next').disabled=view.loading||pager.page>=pager.totalPages;$('error').textContent=view.error||''}function drawTable(rows){$('details').innerHTML=rows.length?'<div class="table-row table-head"><span>时间</span><span>消耗</span><span>模型</span><span class="optional">客户端</span><span class="optional">缓存</span></div>'+rows.map(row=>'<div class="table-row"><span>'+esc(time(row.requestTime))+'</span><strong>'+esc(num(row.credit))+'</strong><span>'+esc(row.model||'未知模型')+'</span><span class="optional">'+esc(row.client||'未知')+'</span><span class="optional">'+esc(row.cacheHit===true?'命中':row.cacheHit===false?'未命中':'未知')+'</span></div>').join(''):'<p class="muted" style="padding:12px">暂无消费明细</p>'}function drawChart(points){if(!points.length){$('trend').innerHTML='<p class="muted">暂无趋势数据</p>';return}const w=900,h=210,p=24,max=Math.max(...points.map(x=>Number(x.credit)),1),step=points.length>1?(w-p*2)/(points.length-1):0,coords=points.map((x,i)=>[p+i*step,h-p-Number(x.credit)/max*(h-p*2)]),path=coords.map((x,i)=>(i?'L':'M')+x.join(',')).join(' '),area=path+'L'+coords.at(-1)[0]+','+(h-p)+'L'+coords[0][0]+','+(h-p)+'Z';$('trend').innerHTML='<svg viewBox="0 0 '+w+' '+h+'"><path class="area" d="'+area+'"/><path class="line" d="'+path+'"/><line id="guide" class="guide" y1="'+p+'" y2="'+(h-p)+'" visibility="hidden"/><circle id="active" class="dot" r="5" visibility="hidden"/><rect id="capture" x="0" y="0" width="'+w+'" height="'+h+'" fill="transparent"/></svg><div id="tip" class="tip" hidden></div>';const cap=$('capture'),guide=$('guide'),active=$('active'),tip=$('tip'),svg=cap.ownerSVGElement;let frame;cap.onpointermove=e=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const box=svg.getBoundingClientRect(),x=(e.clientX-box.left)/box.width*w,index=Math.max(0,Math.min(points.length-1,Math.round((x-p)/(step||1)))),c=coords[index],point=points[index];guide.setAttribute('x1',c[0]);guide.setAttribute('x2',c[0]);guide.setAttribute('visibility','visible');active.setAttribute('cx',c[0]);active.setAttribute('cy',c[1]);active.setAttribute('visibility','visible');tip.hidden=false;tip.style.left=Math.min(box.width-150,c[0]/w*box.width)+'px';tip.style.top=c[1]/h*box.height+'px';tip.innerHTML='<strong>'+esc(time(point.time))+'</strong><br>消耗 '+esc(num(point.credit))+' · '+esc(point.count)+' 次请求'})};cap.onpointerleave=()=>{guide.setAttribute('visibility','hidden');active.setAttribute('visibility','hidden');tip.hidden=true}}`;
	}
}

/** @author ddj 2026年08月03号 @description 校验时间范围。 */
function isRange(value: unknown): value is UsageRange { return value === 'today' || value === '7d' || value === '30d'; }

/** @author ddj 2026年08月03号 @description 校验整数边界。 */
function isInt(value: unknown, min: number, max: number): value is number { return Number.isInteger(value) && Number(value) >= min && Number(value) <= max; }

/** @author ddj 2026年08月03号 @description 生成 CSP nonce。 */
function makeNonce(): string { return [...crypto.getRandomValues(new Uint8Array(16))].map(value => value.toString(16).padStart(2, '0')).join(''); }
