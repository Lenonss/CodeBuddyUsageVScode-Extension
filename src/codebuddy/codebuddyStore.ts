import * as vscode from 'vscode';
import { CodeBuddySession } from './codebuddyTypes';

const SESSION_KEY = 'codebuddy.session';

/** 使用 VS Code SecretStorage 持久化 CodeBuddy 会话。 */
export class CodeBuddyStore {
	/**
	 * 创建安全会话存储。
	 * @author ddj 2026年08月03号
	 * @param secrets VS Code 密钥存储。
	 */
	public constructor(private readonly secrets: vscode.SecretStorage) {}

	/**
	 * 读取并校验已保存会话。
	 * @author ddj 2026年08月03号
	 * @returns 有效会话，不存在或内容无效时返回 undefined。
	 */
	public async load(): Promise<CodeBuddySession | undefined> {
		const value = await this.secrets.get(SESSION_KEY);
		if (!value) return undefined;

		try {
			const parsed: unknown = JSON.parse(value);
			return this.isSession(parsed) ? parsed : undefined;
		} catch {
			return undefined;
		}
	}

	/**
	 * 安全保存完整会话。
	 * @author ddj 2026年08月03号
	 * @param session 待保存会话。
	 */
	public async save(session: CodeBuddySession): Promise<void> {
		await this.secrets.store(SESSION_KEY, JSON.stringify(session));
	}

	/**
	 * 删除已保存会话。
	 * @author ddj 2026年08月03号
	 */
	public async clear(): Promise<void> {
		await this.secrets.delete(SESSION_KEY);
	}

	/**
	 * 判断未知值是否为最小有效会话。
	 * @author ddj 2026年08月03号
	 * @param value 待校验值。
	 * @returns 是否可作为会话使用。
	 */
	private isSession(value: unknown): value is CodeBuddySession {
		if (!value || typeof value !== 'object') return false;
		const session = value as Partial<CodeBuddySession>;
		const tokens = session.tokens;
		return !!tokens
			&& typeof tokens.accessToken === 'string'
			&& tokens.accessToken.length > 0
			&& typeof tokens.expiresAt === 'number'
			&& typeof tokens.domain === 'string';
	}
}
