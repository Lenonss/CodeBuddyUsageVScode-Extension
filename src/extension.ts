import * as vscode from 'vscode';
import { CodeBuddyAuth } from './codebuddy/codebuddyAuth';
import { CodeBuddyClient } from './codebuddy/codebuddyClient';
import { CodeBuddyCtrl } from './codebuddy/codebuddyCtrl';
import { CodeBuddyStore } from './codebuddy/codebuddyStore';
import { readConfig } from './config/configuration';
import { CodeBuddyStatus } from './statusBar/codebuddyStatus';
import { CodeBuddyPanel } from './webview/codebuddyPanel';

/**
 * 激活独立 CodeBuddy 配额扩展。
 * @author ddj 2026年08月03号
 * @param context VS Code 扩展上下文。
 */
export function activate(context: vscode.ExtensionContext): void {
	const client = new CodeBuddyClient('cn');
	const store = new CodeBuddyStore(context.secrets);
	const auth = new CodeBuddyAuth(client, store);
	let controller: CodeBuddyCtrl;
	const status = new CodeBuddyStatus({
		openCommand: 'codebuddyUsage.open',
		loginCommand: 'codebuddyUsage.login'
	});
	const panel = new CodeBuddyPanel(action => controller.handle(action));
	controller = new CodeBuddyCtrl(auth, status, panel, context.globalState, readConfig);

	context.subscriptions.push(
		controller,
		vscode.commands.registerCommand('codebuddyUsage.login', () => controller.login()),
		vscode.commands.registerCommand('codebuddyUsage.open', () => controller.open()),
		vscode.commands.registerCommand('codebuddyUsage.refresh', () => controller.refresh()),
		vscode.commands.registerCommand('codebuddyUsage.logout', () => controller.logout()),
		vscode.commands.registerCommand('codebuddyUsage.cancel', () => controller.cancel()),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration('codebuddyUsage')) controller.configChanged();
		})
	);
	void controller.start().catch(error => {
		const message = error instanceof Error ? error.message : 'CodeBuddy 扩展启动失败';
		void vscode.window.showErrorMessage(message);
	});
}

/**
 * 扩展停用入口，资源由订阅自动释放。
 * @author ddj 2026年08月03号
 */
export function deactivate(): void {}
