import * as vscode from 'vscode';
import { CodeBuddyAuth } from './codebuddy/codebuddyAuth';
import { CodeBuddyClient } from './codebuddy/codebuddyClient';
import { CodeBuddyCtrl } from './codebuddy/codebuddyCtrl';
import { CodeBuddyStore } from './codebuddy/codebuddyStore';
import { readConfig } from './config/configuration';
import { CodeBuddyStatus } from './statusBar/codebuddyStatus';
import { ExtensionUpdater } from './update/extensionUpdater';
import { CodeBuddyPanel } from './webview/codebuddyPanel';
import { SettingsView, SideAction } from './webview/settingsView';
import { UsagePanel } from './webview/usagePanel';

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
	const usagePanel = new UsagePanel(action => controller.usageAction(action));
	controller = new CodeBuddyCtrl(auth, status, panel, usagePanel, context.globalState, readConfig);
	const updater = new ExtensionUpdater(context, () => {
		const config = readConfig();
		return config.updateEnabled ? config.updateHours : 0;
	});
	const handleSide = async (action: SideAction): Promise<void> => {
		if (action === 'openUsage') return controller.openUsage();
		if (action === 'openQuota') return controller.open();
		if (action === 'checkUpdate') return updater.check(true);
		if (action === 'installUpdate') return updater.install();
		return controller.handle(action);
	};
	const settings = new SettingsView(handleSide, readConfig);

	context.subscriptions.push(
		controller, updater, settings, controller.subscribe(snapshot => settings.update(snapshot)),
		updater.subscribe(info => settings.setUpdate(info)),
		vscode.window.registerWebviewViewProvider(SettingsView.viewType, settings, { webviewOptions: { retainContextWhenHidden: true } }),
		vscode.commands.registerCommand('codebuddyUsage.login', () => controller.login()),
		vscode.commands.registerCommand('codebuddyUsage.open', () => controller.open()),
		vscode.commands.registerCommand('codebuddyUsage.openUsage', () => controller.openUsage()),
		vscode.commands.registerCommand('codebuddyUsage.openQuota', () => controller.open()),
		vscode.commands.registerCommand('codebuddyUsage.refresh', () => controller.refresh()),
		vscode.commands.registerCommand('codebuddyUsage.logout', () => controller.logout()),
		vscode.commands.registerCommand('codebuddyUsage.cancel', () => controller.cancel()),
		vscode.commands.registerCommand('codebuddyUsage.checkUpdate', () => updater.check(true)),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (!event.affectsConfiguration('codebuddyUsage')) return;
			controller.configChanged();
			updater.configChanged();
		})
	);
	updater.start();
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
