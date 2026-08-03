import {
	BillingRequest,
	CodeBuddyAccount,
	CodeBuddyBilling,
	CodeBuddyRegion,
	CodeBuddyReply,
	CodeBuddySession,
	CodeBuddyTokens,
	CodeBuddyUsagePage,
	OAuthState,
	RequestOptions,
	TokenPoll,
	UsageRequest
} from './codebuddyTypes';

const USER_AGENT = 'CLI/2.63.2 CodeBuddy/2.63.2';
const DEFAULT_TIMEOUT = 30_000;

/** HTTP 状态及业务错误信息。 */
export class CodeBuddyError extends Error {
	/**
	 * 创建 CodeBuddy API 错误。
	 * @author ddj 2026年08月03号
	 * @param message 错误信息。
	 * @param status HTTP 状态码。
	 * @param code 业务错误码。
	 */
	public constructor(message: string, public readonly status?: number, public readonly code?: number | string) {
		super(message);
		this.name = 'CodeBuddyError';
	}
}

/** 独立 CodeBuddy OAuth 与 Billing HTTP 客户端。 */
export class CodeBuddyClient {
	private readonly authBase: string;
	private readonly billBase: string;
	private readonly domain: string;

	/**
	 * 创建指定区域客户端。
	 * @author ddj 2026年08月03号
	 * @param region CodeBuddy 服务区域。
	 */
	public constructor(region: CodeBuddyRegion = 'cn') {
		const global = region === 'global';
		this.authBase = global ? 'https://www.workbuddy.ai' : 'https://copilot.tencent.com';
		this.billBase = global ? 'https://www.workbuddy.ai' : 'https://copilot.tencent.com';
		this.domain = global ? 'workbuddy.ai' : 'copilot.tencent.com';
	}

	/**
	 * 创建 OAuth state 和浏览器授权地址。
	 * @author ddj 2026年08月03号
	 * @param options 超时和取消选项。
	 * @returns OAuth state。
	 */
	public async getState(options?: RequestOptions): Promise<OAuthState> {
		const url = `${this.authBase}/v2/plugin/auth/state?platform=CLI`;
		const reply = await this.request<Record<string, unknown>>(url, { method: 'POST', body: '{}' }, options);
		const data = this.getData(reply);
		const state = this.text(data.state, data.State);
		if (!state) throw new CodeBuddyError('OAuth state 响应缺少 state。');
		const authUrl = this.text(data.authUrl, data.auth_url, data.AuthURL)
			?? `${this.authBase}/login?state=${encodeURIComponent(state)}&platform=CLI`;
		return { state, authUrl };
	}

	/**
	 * 查询浏览器授权是否已产生令牌。
	 * @author ddj 2026年08月03号
	 * @param state OAuth state。
	 * @param options 超时和取消选项。
	 * @returns pending 或完整令牌。
	 */
	public async pollToken(state: string, options?: RequestOptions): Promise<TokenPoll> {
		const url = `${this.authBase}/v2/plugin/auth/token?state=${encodeURIComponent(state)}`;
		const response = await this.fetchRaw(url, { method: 'GET' }, options);
		if (!response.ok) return { status: 'pending' };
		const reply = await this.readReply<Record<string, unknown>>(response);
		if (!this.isSuccess(reply.code) || !reply.data) return { status: 'pending' };
		const accessToken = this.text(reply.data.accessToken, reply.data.access_token);
		if (!accessToken) return { status: 'pending' };
		return { status: 'complete', tokens: this.mapTokens(reply.data, accessToken) };
	}

	/**
	 * 读取 OAuth 登录账号信息。
	 * @author ddj 2026年08月03号
	 * @param state OAuth state。
	 * @param accessToken 访问令牌。
	 * @param options 超时和取消选项。
	 * @returns 账号信息。
	 */
	public async getAccount(state: string, accessToken: string, options?: RequestOptions): Promise<CodeBuddyAccount> {
		const url = `${this.authBase}/v2/plugin/login/account?state=${encodeURIComponent(state)}`;
		const reply = await this.request<Record<string, unknown>>(url, {
			method: 'GET', headers: { Authorization: `Bearer ${accessToken}` }
		}, options);
		const data = this.getData(reply);
		const uid = this.text(data.uid, data.UID);
		if (!uid) throw new CodeBuddyError('账号响应缺少 uid。');
		return {
			uid,
			enterpriseId: this.text(data.enterpriseId, data.enterprise_id, data.EnterpriseID),
			nickname: this.text(data.nickname, data.Nickname)
		};
	}

	/**
	 * 使用 refresh token 换取新令牌。
	 * @author ddj 2026年08月03号
	 * @param session 当前会话。
	 * @param options 超时和取消选项。
	 * @returns 保留缺省字段后的新令牌。
	 */
	public async refresh(session: CodeBuddySession, options?: RequestOptions): Promise<CodeBuddyTokens> {
		const refreshToken = session.tokens.refreshToken;
		if (!refreshToken) throw new CodeBuddyError('当前会话没有 refresh token。');
		const headers: Record<string, string> = {
			'X-Refresh-Token': refreshToken,
			'X-Auth-Refresh-Source': 'workbuddy'
		};
		if (session.account?.enterpriseId) headers['X-Enterprise-Id'] = session.account.enterpriseId;
		const url = `${this.authBase}/v2/plugin/auth/token/refresh`;
		const reply = await this.request<Record<string, unknown>>(url, { method: 'POST', headers, body: '{}' }, options);
		const data = this.getData(reply);
		const accessToken = this.text(data.accessToken);
		if (!accessToken) throw new CodeBuddyError('刷新响应缺少 accessToken。');
		return this.mapTokens(data, accessToken, session.tokens);
	}

	/**
	 * 查询用户资源和套餐包原始数据。
	 * @author ddj 2026年08月03号
	 * @param session 当前会话。
	 * @param query 可选账单查询参数。
	 * @param options 超时和取消选项。
	 * @returns 原始 Billing 数据。
	 */
	public async getBilling(session: CodeBuddySession, query?: BillingRequest, options?: RequestOptions): Promise<CodeBuddyBilling> {
		const url = `${this.billBase}/v2/billing/meter/get-user-resource`;
		const headers = this.billHeaders(session);
		const body = JSON.stringify(query ?? this.billQuery());
		const reply = await this.request<CodeBuddyBilling>(url, { method: 'POST', headers, body }, options);
		return this.getData(reply);
	}

	/**
	 * 查询真实逐次消费流水。
	 * @author ddj 2026年08月03号
	 * @param session 当前会话。
	 * @param query 时间范围与分页参数。
	 * @param options 超时和取消选项。
	 * @returns 原始消费明细分页数据。
	 */
	public async getUsage(session: CodeBuddySession, query: UsageRequest, options?: RequestOptions): Promise<CodeBuddyUsagePage> {
		const url = this.usageUrl();
		const headers = this.billHeaders(session);
		headers['X-Client-Platform'] = 'web';
		const reply = await this.request<CodeBuddyUsagePage>(url, {
			method: 'POST', headers, body: JSON.stringify(query)
		}, options);
		return this.getData(reply);
	}

	/**
	 * 获取真实消费明细端点。
	 * @author ddj 2026年08月03号
	 * @returns 当前区域的消费明细地址。
	 */
	private usageUrl(): string {
		return this.domain === 'workbuddy.ai'
			? `${this.billBase}/billing/meter/get-user-request-usage`
			: 'https://www.codebuddy.cn/billing/meter/get-user-request-usage';
	}

	/**
	 * 生成账单鉴权请求头。
	 * @author ddj 2026年08月03号
	 * @param session 当前会话。
	 * @returns 请求头集合。
	 */
	private billHeaders(session: CodeBuddySession): Record<string, string> {
		const headers: Record<string, string> = { Authorization: `Bearer ${session.tokens.accessToken}` };
		if (session.account?.uid) headers['X-User-Id'] = session.account.uid;
		if (session.account?.enterpriseId) {
			headers['X-Enterprise-Id'] = session.account.enterpriseId;
			headers['X-Tenant-Id'] = session.account.enterpriseId;
		}
		if (session.tokens.domain) headers['X-Domain'] = session.tokens.domain;
		return headers;
	}

	/**
	 * 生成默认账单查询。
	 * @author ddj 2026年08月03号
	 * @returns 默认账单查询参数。
	 */
	private billQuery(): BillingRequest {
		return {
			PageNumber: 1,
			PageSize: 100,
			ProductCode: 'p_tcaca',
			Status: [0, 3],
			PackageEndTimeRangeBegin: this.localTime(new Date()),
			PackageEndTimeRangeEnd: '2126-12-31 23:59:59'
		};
	}

	/**
	 * 发送请求并校验 HTTP 与业务状态。
	 * @author ddj 2026年08月03号
	 * @param url 请求地址。
	 * @param init fetch 参数。
	 * @param options 超时和取消选项。
	 * @returns 已校验响应信封。
	 */
	private async request<T>(url: string, init: RequestInit, options?: RequestOptions): Promise<CodeBuddyReply<T>> {
		const response = await this.fetchRaw(url, init, options);
		const reply = await this.readReply<T>(response);
		if (!response.ok || !this.isSuccess(reply.code)) {
			throw new CodeBuddyError(reply.msg ?? `CodeBuddy 请求失败 (${response.status})。`, response.status, reply.code);
		}
		return reply;
	}

	/**
	 * 使用组合 AbortSignal 执行 Node fetch。
	 * @author ddj 2026年08月03号
	 * @param url 请求地址。
	 * @param init fetch 参数。
	 * @param options 超时和取消选项。
	 * @returns 原始响应。
	 */
	private async fetchRaw(url: string, init: RequestInit, options?: RequestOptions): Promise<Response> {
		const timeout = AbortSignal.timeout(options?.timeoutMs ?? DEFAULT_TIMEOUT);
		const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
		const headers = new Headers(init.headers);
		headers.set('Accept', 'application/json');
		headers.set('User-Agent', USER_AGENT);
		if (init.body !== undefined) headers.set('Content-Type', 'application/json');
		return fetch(url, { ...init, headers, signal });
	}

	/**
	 * 解析 JSON 响应信封。
	 * @author ddj 2026年08月03号
	 * @param response HTTP 响应。
	 * @returns API 响应信封。
	 */
	private async readReply<T>(response: Response): Promise<CodeBuddyReply<T>> {
		try {
			return await response.json() as CodeBuddyReply<T>;
		} catch {
			throw new CodeBuddyError(`CodeBuddy 返回了无效 JSON (${response.status})。`, response.status);
		}
	}

	/**
	 * 读取成功信封的数据。
	 * @author ddj 2026年08月03号
	 * @param reply API 响应信封。
	 * @returns 数据对象。
	 */
	private getData<T>(reply: CodeBuddyReply<T>): T {
		if (reply.data === undefined) throw new CodeBuddyError('CodeBuddy 响应缺少 data。');
		return reply.data;
	}

	/**
	 * 将接口字段映射为令牌。
	 * @author ddj 2026年08月03号
	 * @param data 原始令牌字段。
	 * @param accessToken 已校验访问令牌。
	 * @param prior 刷新前令牌。
	 * @returns 标准令牌。
	 */
	private mapTokens(data: Record<string, unknown>, accessToken: string, prior?: CodeBuddyTokens): CodeBuddyTokens {
		const expiresIn = this.number(data.expiresIn, data.expires_in);
		return {
			accessToken,
			refreshToken: this.text(data.refreshToken, data.refresh_token) ?? prior?.refreshToken,
			expiresAt: expiresIn > 0 ? Math.floor(Date.now() / 1000) + expiresIn : prior?.expiresAt ?? 0,
			domain: this.text(data.domain) ?? prior?.domain ?? this.domain
		};
	}

	/**
	 * 取得第一个非空字符串。
	 * @author ddj 2026年08月03号
	 * @param values 候选值。
	 * @returns 非空字符串。
	 */
	private text(...values: unknown[]): string | undefined {
		return values.find((value): value is string => typeof value === 'string' && value.length > 0);
	}

	/**
	 * 取得第一个有限数字。
	 * @author ddj 2026年08月03号
	 * @param values 候选值。
	 * @returns 有限数字，缺省为零。
	 */
	private number(...values: unknown[]): number {
		for (const value of values) {
			const parsed = Number(value);
			if (value !== undefined && Number.isFinite(parsed)) return parsed;
		}
		return 0;
	}

	/**
	 * 判断业务状态是否成功。
	 * @author ddj 2026年08月03号
	 * @param code 业务状态码。
	 * @returns 是否为零。
	 */
	private isSuccess(code: number | string): boolean {
		return String(code) === '0';
	}

	/**
	 * 格式化本地账单查询时间。
	 * @author ddj 2026年08月03号
	 * @param date 待格式化时间。
	 * @returns yyyy-MM-dd HH:mm:ss。
	 */
	private localTime(date: Date): string {
		const value = (number: number): string => String(number).padStart(2, '0');
		return `${date.getFullYear()}-${value(date.getMonth() + 1)}-${value(date.getDate())} `
			+ `${value(date.getHours())}:${value(date.getMinutes())}:${value(date.getSeconds())}`;
	}
}
