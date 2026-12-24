# dsh-connections

通过 SSH 在远端电脑上持续运行 DeepSeek Harness，在本地应用中使用它的项目、会话和文件。

- 在同一 Workspaces 列表切换本机和远端项目，聊天与文件使用各自主机的原生界面。
- 从 SSH 配置批量添加主机，保存前可测试连接；启用的连接随应用启动恢复。
- 托管模式自动安装独立的远端服务，关闭本地应用后远端仍可继续运行；也可连接已有服务。
- 在设置中选择主机，分别管理模型、账号和插件。

## 安装

本版适配 **Harness `0.4.0-alpha.1`（预览版）**，同时支持[兼容范围](docs/harness-compatibility.md)内的 0.2 和 0.3。请使用系统 OpenSSH。Harness 0.4 预览版要求 Node.js `^24.22.3 || >=26.13.1`，插件自身最低要求 Node.js 22.12。

在 Web 配置中新装或升级时，请指定完整版本号。pnpm 可能会跳过刚发布的版本，省略版本号或使用 `@latest` 都可能装到旧版。

```sh
dsh plugin --profile web add @xunz03/dsh-connections@0.1.13
```

1. 在运行本地 Harness 的电脑上，先确认 `ssh <主机>` 可以通过密钥或 SSH agent 连接。
2. 启用插件，打开 **设置 → 连接**，选择 SSH 主机或手动添加，保存后立即连接。
3. 在 **Workspaces → Add workspace** 选择远端电脑，打开项目或会话。
4. 在 0.4 主机的工作区菜单中选择 **编辑工作区**，可以重命名或增删目录。远端目录由对应主机选择和保存。

默认托管模式要求远端 **Linux、Node.js ^24.22.3 或 ≥26.13.1、npm、flock、tar、systemd 用户服务及 linger**。已有服务的接入方法见[使用指南](docs/usage.md#connect-an-existing-service)。

## 使用边界

- 远端内容需通过本机原生 Desktop，或同机的 HTTP `localhost` / `127.0.0.1` 浏览器访问；暂不提供手机、公网入口或设备配对。
- 列表内 **New Session** 和对应快捷键跟随所选主机；原生顶部 **New Session** 返回本机。
- 会话、文件、模型凭据和插件归各自主机所有，不自动同步。断开连接不停止远端服务。
- 新装及手动升级托管主机默认使用 `0.4.0-alpha.1`。更新插件或重新连接会保留已安装的远端 Harness 版本。支持的七个远端版本和迁移说明见[兼容性](docs/harness-compatibility.md)。

## 文档

- [使用指南与排障](docs/usage.md)
- [设置、模型与插件归属](docs/host-settings.md)
- [架构设计](docs/design.md) · [统一工作区](docs/unified-workspaces.md)
- [开发与验证](docs/development.md) · [性能与测量边界](docs/performance.md)
- [已知限制与路线](docs/roadmap.md)
- [版本记录](docs/changelog.md) · [发布流程](docs/releasing.md)

## 许可证

[MIT](LICENSE)。上游适配代码与许可说明见 [NOTICE](NOTICE)。
