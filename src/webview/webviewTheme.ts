/**
 * 提供侧边栏与用量页共享的 VS Code 主题样式。
 * @author ddj 2026年08月03号
 * @returns 主题自适应 CSS。
 */
export function webviewTheme(): string {
	return `:root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;color:var(--vscode-foreground);background:var(--vscode-sideBar-background,var(--vscode-editor-background));font:12px var(--vscode-font-family)}button,input,select{font:inherit}button{border:0;border-radius:4px;padding:7px 12px;color:var(--vscode-button-foreground);background:var(--vscode-button-background);cursor:pointer;transition:filter .15s,transform .15s}button:hover{filter:brightness(1.08);transform:translateY(-1px)}button.secondary{color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground)}button:disabled{opacity:.5;cursor:default;transform:none}.card{border:1px solid var(--vscode-panel-border);border-radius:8px;background:var(--vscode-editorWidget-background);padding:12px}.muted{color:var(--vscode-descriptionForeground)}.value{font-size:20px;font-weight:600}.row{display:flex;align-items:center;justify-content:space-between;gap:8px}.grid{display:grid;gap:10px}.ok{color:var(--vscode-testing-iconPassed)}.warn{color:var(--vscode-editorWarning-foreground)}.danger{color:var(--vscode-errorForeground)}input,select{width:100%;margin-top:5px;padding:6px;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border);border-radius:3px}`;
}
