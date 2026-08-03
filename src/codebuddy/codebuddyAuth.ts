import { CodeBuddyClient, CodeBuddyError } from './codebuddyClient';
import { CodeBuddyStore } from './codebuddyStore';
import {
	AuthOptions,
	AuthStatus,
	BillingRequest,
	CodeBuddyBilling,
	CodeBuddySession,
	CodeBuddyUsagePage,
	RequestOptions,
	UsageRequest
} from './codebuddyTypes';

const DEFAULT_POLL_MS = 3_000;
const DEFAULT_POLL_TIMEOUT = 300_000;

/** 协调 CodeBuddy 登录、刷新、注销与自动重试。 */
export class CodeBuddyAuth {
	private active?: AbortController;
	private status: AuthStatus = { state: 'signedOut', refreshing: false };

	/**
	 * 创建认证服务。
	 * @author ddj 2026年08月03号
	 * @param client CodeBuddy HTTP 客户端。
	 * @param store CodeBuddy 安全会话存储。
	 */
	public constructor(private readonly client: CodeBuddyClient, private readonly store: CodeBuddyStore) {}

	/**
	 * 读取当前认证状态快照。
	 * @author ddj 2026年08月03号
	 * @returns 不含令牌的认证状态。
	 */
	public getStatus(): AuthStatus {
		return this.status;
	}

	/**
	 * 读取安全存储中的当前会话。
	 * @author ddj 2026年08月03号
	 * @returns 当前会话。
	 */
	public async getSession(): Promise<CodeBuddySession | undefined> {
		return this.store.load();
	}

	/**
	 * 启动浏览器 OAuth 并轮询至登录完成。
	 * @author ddj 2026年08月03号
	 * @param options 登录轮询、超时及回调选项。
	 * @returns 新会话。
	 */
	public async login(options?: AuthOptions): Promise<CodeBuddySession> {
		const signal = this.start(options?.signal);
		try {
			const oauth = await this.client.getState({ signal, timeoutMs: options?.timeoutMs });
			this.status = { state: 'signingIn', refreshing: false, authUrl: oauth.authUrl };
			await options?.onAuthUrl?.(oauth.authUrl);
			const session = await this.waitToken(oauth.state, signal, options);
			await this.store.save(session);
			this.status = { state: 'signedIn', refreshing: false, account: session.account };
			return session;
		} catch (error) {
			this.setError(error);
			throw error;
		} finally {
			this.finish(signal);
		}
	}

	/**
	 * 强制刷新当前令牌并保存轮换结果。
	 * @author ddj 2026年08月03号
	 * @param options 超时和取消选项。
	 * @returns 刷新后的会话。
	 */
	public async refresh(options?: RequestOptions): Promise<CodeBuddySession> {
		const signal = this.start(options?.signal);
		const session = await this.needSession();
		this.status = { state: 'signedIn', refreshing: true, account: session.account };
		try {
			const tokens = await this.client.refresh(session, { ...options, signal });
			const updated = { ...session, tokens };
			await this.store.save(updated);
			this.status = { state: 'signedIn', refreshing: false, account: updated.account };
			return updated;
		} catch (error) {
			this.setSignedError(session, error);
			throw error;
		} finally {
			this.finish(signal);
		}
	}

	/**
	 * 查询 Billing；401 时仅刷新并重试一次。
	 * @author ddj 2026年08月03号
	 * @param query 可选账单查询条件。
	 * @param options 超时和取消选项。
	 * @returns 原始 Billing 数据。
	 */
	public async getBilling(query?: BillingRequest, options?: RequestOptions): Promise<CodeBuddyBilling> {
		let session = await this.needSession();
		try {
			return await this.client.getBilling(session, query, options);
		} catch (error) {
			if (!(error instanceof CodeBuddyError) || error.status !== 401) throw error;
			session = await this.refresh(options);
			return this.client.getBilling(session, query, options);
		}
	}

	/**
	 * 查询真实消费流水；401 时仅刷新并重试一次。
	 * @author ddj 2026年08月03号
	 * @param query 时间范围与分页参数。
	 * @param options 超时和取消选项。
	 * @returns 原始消费明细分页数据。
	 */
	public async getUsage(query: UsageRequest, options?: RequestOptions): Promise<CodeBuddyUsagePage> {
		let session = await this.needSession();
		try {
			return await this.client.getUsage(session, query, options);
		} catch (error) {
			if (!(error instanceof CodeBuddyError) || error.status !== 401) throw error;
			session = await this.refresh(options);
			return this.client.getUsage(session, query, options);
		}
	}

	/**
	 * 取消当前登录或刷新操作。
	 * @author ddj 2026年08月03号
	 */
	public cancel(): void {
		this.active?.abort();
	}

	/**
	 * 取消活动操作并删除保存的会话。
	 * @author ddj 2026年08月03号
	 */
	public async logout(): Promise<void> {
		this.cancel();
		await this.store.clear();
		this.status = { state: 'signedOut', refreshing: false };
	}

	/**
	 * 轮询令牌并补充账号信息。
	 * @author ddj 2026年08月03号
	 * @param state OAuth state。
	 * @param signal 取消信号。
	 * @param options 登录选项。
	 * @returns 完整会话。
	 */
	private async waitToken(state: string, signal: AbortSignal, options?: AuthOptions): Promise<CodeBuddySession> {
		const pollMs = options?.pollMs ?? DEFAULT_POLL_MS;
		const deadline = Date.now() + (options?.pollTimeoutMs ?? DEFAULT_POLL_TIMEOUT);
		while (Date.now() < deadline) {
			const result = await this.client.pollToken(state, { signal, timeoutMs: options?.timeoutMs });
			if (result.status === 'complete') {
				const account = await this.client.getAccount(state, result.tokens.accessToken, { signal, timeoutMs: options?.timeoutMs });
				return { tokens: result.tokens, account };
			}
			await this.delay(pollMs, signal);
		}
		throw new CodeBuddyError('CodeBuddy 登录轮询超时。');
	}

	/**
	 * 创建可由外部及服务本身共同取消的信号。
	 * @author ddj 2026年08月03号
	 * @param external 外部取消信号。
	 * @returns 当前操作取消信号。
	 */
	private start(external?: AbortSignal): AbortSignal {
		this.cancel();
		this.active = new AbortController();
		const controller = this.active;
		if (external?.aborted) controller.abort(external.reason);
		external?.addEventListener('abort', () => controller.abort(external.reason), { once: true });
		return controller.signal;
	}

	/**
	 * 清理已结束操作的控制器。
	 * @author ddj 2026年08月03号
	 * @param signal 已结束操作信号。
	 */
	private finish(signal: AbortSignal): void {
		if (this.active?.signal === signal) this.active = undefined;
	}

	/**
	 * 等待指定时长并支持取消。
	 * @author ddj 2026年08月03号
	 * @param ms 等待毫秒数。
	 * @param signal 取消信号。
	 */
	private async delay(ms: number, signal: AbortSignal): Promise<void> {
		await new Promise<void>((resolve, reject) => {
			const timer = setTimeout(resolve, ms);
			signal.addEventListener('abort', () => {
				clearTimeout(timer);
				reject(signal.reason ?? new Error('操作已取消。'));
			}, { once: true });
		});
	}

	/**
	 * 获取会话，不存在时抛出认证错误。
	 * @author ddj 2026年08月03号
	 * @returns 当前有效会话。
	 */
	private async needSession(): Promise<CodeBuddySession> {
		const session = await this.store.load();
		if (!session) throw new CodeBuddyError('CodeBuddy 尚未登录。');
		return session;
	}

	/**
	 * 写入通用失败状态。
	 * @author ddj 2026年08月03号
	 * @param error 原始错误。
	 */
	private setError(error: unknown): void {
		this.status = { state: 'error', refreshing: false, error: this.errorText(error) };
	}

	/**
	 * 写入保留登录态的失败状态。
	 * @author ddj 2026年08月03号
	 * @param session 当前会话。
	 * @param error 原始错误。
	 */
	private setSignedError(session: CodeBuddySession, error: unknown): void {
		this.status = {
			state: 'signedIn', refreshing: false, account: session.account, error: this.errorText(error)
		};
	}

	/**
	 * 将未知错误转换为可展示文本。
	 * @author ddj 2026年08月03号
	 * @param error 原始错误。
	 * @returns 错误文本。
	 */
	private errorText(error: unknown): string {
		return error instanceof Error ? error.message : String(error);
	}
}
