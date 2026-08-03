# CodeBuddy Usage

独立的 VS Code 扩展，用于查看 CodeBuddy CN 积分余额与真实消费记录。

## 功能

- Activity Bar 中提供“CodeBuddy Usage”侧边栏，并带有“用量分析”“配额包”“设置与状态”菜单及标题栏快捷按钮。
- 用量分析与配额包为两个独立页面；原“打开配额面板”命令保持兼容。
- 用量分析支持今日、近 7 天、近 30 天范围，详情采用服务端分页并可选择每页 10/20/50/100 条。
- 趋势图今日按小时、其他范围按本地自然日聚合；鼠标移动时显示跟随竖线、活动点、时间、消耗和请求数。
- 缓存命中率只在接口明确返回 `cacheHit`、`cache_hit` 或 `cached` 字段时计算，否则显示“暂不可用”。
- 支持从项目 GitHub Releases 自动或手动检查更新，并安装 Release 中的 HTTPS `.vsix` 资产。

## 状态栏

登录后状态栏显示：

`今日 123｜剩余 4567`

- `今日`：通过 CodeBuddy 官方个人中心使用的 `https://www.codebuddy.cn/billing/meter/get-user-request-usage` 接口，按本地自然日汇总真实 Request 消耗。
- `剩余`：汇总所有当前有效周期包和赠送包的可消费积分，不再使用单个套餐的剩余百分比。
- 悬浮状态栏：显示今日消耗、有效总余额、更新时间，以及最近五条真实消费记录。

CodeBuddy 官方说明用量数据可能延迟 2–3 小时，因此今日消耗不一定实时变化。若账号权限或服务端版本不支持消费明细，扩展仍会显示余额，并明确提示“消费明细不可用”，不会使用本地余额差值伪造记录。

## 数据安全

OAuth Token 仅保存在 VS Code `SecretStorage`。扩展不持久化消费明细，不记录 Token、完整请求头、用户标识或原始服务端响应。

## 开发验证

```powershell
npm test
npm run check
npm run bundle
npm run package
```
