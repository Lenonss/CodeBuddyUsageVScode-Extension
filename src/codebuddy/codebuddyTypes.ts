/** CodeBuddy 支持的服务区域。 @author ddj 2026年08月03号 */
export type CodeBuddyRegion = 'cn' | 'global';

/** CodeBuddy API 通用响应信封。 @author ddj 2026年08月03号 */
export interface CodeBuddyReply<T> {
	code: number | string;
	msg?: string;
	data?: T;
}

/** OAuth state 接口结果。 @author ddj 2026年08月03号 */
export interface OAuthState {
	state: string;
	authUrl: string;
}

/** Token 轮询状态。 @author ddj 2026年08月03号 */
export type TokenPoll =
	| { status: 'pending' }
	| { status: 'complete'; tokens: CodeBuddyTokens };

/** CodeBuddy 令牌。 @author ddj 2026年08月03号 */
export interface CodeBuddyTokens {
	accessToken: string;
	refreshToken?: string;
	expiresAt: number;
	domain: string;
}

/** 脱敏展示所需的账号信息。 @author ddj 2026年08月03号 */
export interface CodeBuddyAccount {
	uid: string;
	enterpriseId?: string;
	nickname?: string;
}

/** 持久化的 CodeBuddy 会话。 @author ddj 2026年08月03号 */
export interface CodeBuddySession {
	tokens: CodeBuddyTokens;
	account?: CodeBuddyAccount;
}

/** 认证状态快照。 @author ddj 2026年08月03号 */
export type AuthStatus =
	| { state: 'signedOut'; refreshing: false }
	| { state: 'signingIn'; refreshing: false; authUrl: string }
	| { state: 'signedIn'; refreshing: boolean; account?: CodeBuddyAccount; error?: string }
	| { state: 'error'; refreshing: false; error: string };

/** 单次 HTTP 请求选项。 @author ddj 2026年08月03号 */
export interface RequestOptions {
	signal?: AbortSignal;
	timeoutMs?: number;
}

/** 登录轮询选项。 @author ddj 2026年08月03号 */
export interface AuthOptions extends RequestOptions {
	pollMs?: number;
	pollTimeoutMs?: number;
	onAuthUrl?: (authUrl: string) => void | Promise<void>;
}

/** 账单查询参数。 @author ddj 2026年08月03号 */
export interface BillingRequest {
	PageNumber: number;
	PageSize: number;
	ProductCode: string;
	Status: number[];
	PackageEndTimeRangeBegin: string;
	PackageEndTimeRangeEnd: string;
}

/** 用量明细查询参数。 @author ddj 2026年08月03号 */
export interface UsageRequest {
	startTime: string;
	endTime: string;
	pageNum: number;
	pageSize: number;
}

/** CodeBuddy 原始逐次用量记录。 @author ddj 2026年08月03号 */
export interface CodeBuddyRawUsage {
	requestId?: string;
	credit?: number | string;
	model?: string;
	client?: string;
	requestTime?: string;
	inputTrunc?: string;
	input?: string;
	cacheHit?: boolean | number | string;
	cache_hit?: boolean | number | string;
	cached?: boolean | number | string;
	[key: string]: unknown;
}

/** 用量明细分页数据。 @author ddj 2026年08月03号 */
export interface CodeBuddyUsagePage {
	data?: CodeBuddyRawUsage[];
	total?: number | string;
	[key: string]: unknown;
}

/** 标准化逐次消费记录。 @author ddj 2026年08月03号 */
export interface CodeBuddyUsage {
	requestId: string;
	credit: number;
	model?: string;
	client?: string;
	requestTime: number;
	description?: string;
	cacheHit?: boolean;
}

/** 消耗趋势时间点。 @author ddj 2026年08月03号 */
export interface UsagePoint {
	time: number;
	credit: number;
	count: number;
}

/** 缓存命中统计。 @author ddj 2026年08月03号 */
export type CacheStats =
	| { status: 'available'; hits: number; samples: number; rate: number }
	| { status: 'unsupported' }
	| { status: 'empty' };

/** 用量统计展示模型。 @author ddj 2026年08月03号 */
export interface UsageStats {
	totalUsed: number;
	count: number;
	details: CodeBuddyUsage[];
	trend: UsagePoint[];
	cache: CacheStats;
	truncated: boolean;
}

/** 用量页服务端分页信息。 @author ddj 2026年08月03号 */
export interface UsagePager {
	page: number;
	pageSize: number;
	total: number;
	totalPages: number;
}

/** 独立用量分析页面状态。 @author ddj 2026年08月03号 */
export interface UsageViewState {
	range: 'today' | '7d' | '30d';
	rangeLabel: string;
	stats: UsageStats;
	pager: UsagePager;
	loading: boolean;
	complete: boolean;
	error?: string;
}

/** 消费明细展示状态。 @author ddj 2026年08月03号 */
export interface CodeBuddyUsageInfo {
	todayUsed: number;
	recent: CodeBuddyUsage[];
	available: boolean;
	stats?: UsageStats;
	error?: string;
}

/** 精确数值包装。 @author ddj 2026年08月03号 */
export interface CodeBuddyPrecise {
	precise?: number | string;
	[key: string]: unknown;
}

/** CodeBuddy 原始套餐包。 @author ddj 2026年08月03号 */
export interface CodeBuddyRawPack {
	PackageId?: string;
	PackageName?: string;
	Cycle?: CodeBuddyPrecise;
	Capacity?: CodeBuddyPrecise;
	CycleEndTime?: number | string;
	DeductionEndTime?: number | string;
	CycleCapacitySize?: number | string;
	CycleCapacitySizePrecise?: number | string;
	CycleCapacityUsed?: number | string;
	CycleCapacityUsedPrecise?: number | string;
	CycleCapacityRemain?: number | string;
	CapacitySize?: number | string;
	CapacitySizePrecise?: number | string;
	CapacityUsed?: number | string;
	CapacityUsedPrecise?: number | string;
	CapacityRemain?: number | string;
	[key: string]: unknown;
}

/** 账单资源数据。 @author ddj 2026年08月03号 */
export interface CodeBuddyData {
	Accounts?: CodeBuddyRawPack[];
	TotalDosage?: number | string;
	[key: string]: unknown;
}

/** 账单接口原始响应。 @author ddj 2026年08月03号 */
export interface CodeBuddyBilling {
	Response?: { Data?: CodeBuddyData; [key: string]: unknown };
	Data?: CodeBuddyData;
	[key: string]: unknown;
}

/** 标准化套餐类型。 @author ddj 2026年08月03号 */
export type CodeBuddyPackKind = 'cycle' | 'gift' | 'unknown';

/** 标准化配额包。 @author ddj 2026年08月03号 */
export interface CodeBuddyPack {
	key: string;
	name: string;
	kind: CodeBuddyPackKind;
	total: number;
	used: number;
	remaining: number;
	remainingPercent: number;
	endTime?: number;
	validUntil?: number;
}

/** 标准化配额结果。 @author ddj 2026年08月03号 */
export interface CodeBuddyQuota {
	packs: CodeBuddyPack[];
	updatedAt: number;
}

/** 脱敏后的 CodeBuddy 展示快照。 @author ddj 2026年08月03号 */
export interface CodeBuddySnapshot {
	authenticated: boolean;
	status: 'signedOut' | 'signingIn' | 'authenticated' | 'error';
	account?: { displayName?: string };
	packages: CodeBuddyPack[];
	summary?: CodeBuddySummary;
	daily?: DailyBudget;
	usage?: CodeBuddyUsageInfo;
	usageView?: UsageViewState;
	updatedAt?: number;
	error?: string;
}

/** 配额摘要。 @author ddj 2026年08月03号 */
export interface CodeBuddySummary {
	total: number;
	used: number;
	remaining: number;
	urgent?: CodeBuddyPack;
}

/** 日可用余额展示模型。 @author ddj 2026年09月02号 */
export interface DailyBudget {
	total: number;
	used: number;
	remaining: number;
	days: number;
}

/** 配额告警类型。 @author ddj 2026年08月03号 */
export type CodeBuddyAlertKind = 'low' | 'expiring';

/** 稳定可去重的配额告警。 @author ddj 2026年08月03号 */
export interface CodeBuddyAlert {
	key: string;
	kind: CodeBuddyAlertKind;
	packKey: string;
	value: number;
	message: string;
}
