# CodeBuddy Usage

独立的 VS Code 扩展，用于查看 CodeBuddy CN 积分余额与真实消费记录。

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
