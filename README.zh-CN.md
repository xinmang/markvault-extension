# MarkVault 扩展

[English](README.md) | 简体中文

在浏览器中保存网页、整理标签页，并连接自己的 MarkVault 实例。

[![构建与发布](https://github.com/xinmang/markvault-extension/actions/workflows/extension.yml/badge.svg)](https://github.com/xinmang/markvault-extension/actions/workflows/extension.yml)
[![许可证：CC BY-NC 4.0](https://img.shields.io/badge/License-CC%20BY--NC%204.0-lightgrey.svg)](LICENSE)

面向 Chrome、Edge、Brave、Opera 的 Manifest V3 扩展，包含弹出窗口、设置页和新标签页。

[下载安装包](https://github.com/xinmang/markvault-extension/releases/latest/download/markvault-extension-chrome.zip) · [版本记录](https://github.com/xinmang/markvault-extension/releases) · [问题反馈](https://github.com/xinmang/markvault-extension/issues) · [依赖审计](docs/DEPENDENCY-AUDIT.md)

## 功能

- **网页收藏**：编辑标题、描述和标签，同步到 MarkVault。可同时填写私人备注。对已收藏的网页填写备注并保存时，只追加这条备注，不覆盖原书签或媒体。
- **书签备注**：访问已收藏网页时，点击右下角的悬浮按钮查看该页备注。点击悬浮按钮旁或侧边栏顶部的齿轮，可直接切换显示方式和备注范围，选择会自动保存。在扩展设置的「书签备注」里可关闭入口、选择四角按钮或左右侧边栏，并切换当前页或同一网站（协议、主机和端口相同）的备注。查看需要 `bookmarks.read`，追加需要 `bookmarks.note`。即使在「同一网站」模式，新增备注也只写入当前页。备注最多 2000 个字符，不进入公开描述或 AI 请求。具有 `bookmarks.update` 或 `bookmarks.*` 权限的密钥还可置顶、取消置顶、编辑和删除备注。
- **AI 辅助**：推荐标签、改写描述，两类模型可分别配置。
- **标签页组**：在「收纳标签页 → 当前窗口」中，点击选中网页旁的备注图标，可为每个标签页单独写备注。同一网址打开多次也能分别记录。切换到「已保存的组」，可选择分组、展开标签页查看备注或重新打开网页。
- **快照与截图**：保存网页快照，或把帖子正文渲染成干净的图文卡片。
- **新标签页**：快捷入口、文件夹、组件和外观设置。
- **浏览器书签**：HTML 和 JSON 文件都可以直接导入，AI 整理默认关闭。导入到 MarkVault 时保留文件中的标题、描述和标签，按批次创建并统计成功、跳过和失败数量。导入到新标签页时，只写入浏览器的 MarkVault 书签文件夹。

## 安装

1. 从 [最新 Release](https://github.com/xinmang/markvault-extension/releases/latest) 下载 `markvault-extension-chrome.zip`。GitHub 自动生成的源码压缩包不能直接加载。
2. 打开 `chrome://extensions/` 或 `edge://extensions/`，开启**开发者模式**。
3. 选择**加载已解压的扩展程序**，选中包含 `manifest.json` 的解压目录。
4. 将扩展固定到工具栏，并打开设置。

用 `checksums.sha256` 校验安装包：

```bash
sha256sum --check checksums.sha256                              # Linux
shasum -a 256 -c checksums.sha256                               # macOS
Get-FileHash .\markvault-extension-chrome.zip -Algorithm SHA256 # Windows
```

更新时保留原目录，替换文件后在扩展管理页点击**重新加载**。不要先卸载扩展，否则本地设置可能丢失。

## 连接 MarkVault

1. 部署并登录 [MarkVault](https://github.com/xinmang/MarkVault)，在**设置 → API** 中创建 API Key。
2. 在扩展设置中填写实例地址（例如 `https://bookmarks.example.com` 或 `http://localhost:8787`）和 API Key。点击「测试连接」可核对书签、标签、私人备注及标签页组权限。自定义密钥缺少 `user.read` 时，扩展无法显示权限清单。
3. 需要 AI 时，配置服务商、接口地址和密钥，再分别选择标签模型和描述模型。
4. 网站截图默认对 `x.com`、`twitter.com`、`linux.do` 开启，可在扩展设置中增删网站。

如果实例拒绝扩展的跨域请求，把扩展来源加入主项目 `.env` 并重启：

```dotenv
CORS_ALLOWED_ORIGINS=chrome-extension://<扩展ID>
```

## 标签页备注

MarkVault 0.1.10 支持给组内的单个标签页添加私人备注。每条最多 2000 个字符，与书签备注分开保存。收纳时可直接新建组，也可在「选项」里选择已有组或文件夹。

- 查看需要 `tab_groups.read`，追加还需要 `tab_groups.note`，置顶、编辑和删除需要 `tab_groups.update`。新建组需要 `tab_groups.create`，向已有组添加网页需要读取和更新权限。
- 主站先保存标签页，再逐条接收备注。如果备注未确认写入，请先核对主站，再点击「重试备注」。扩展只重试能确认归属的备注，未能匹配的内容请复制后手动添加。
- 草稿只在本次弹窗中保留。关闭弹窗、返回首页或更换连接前，请复制需要保留的草稿。带备注的收纳需要连接主站。

## 外观主题

打开扩展设置的**外观 → 主题样式**，选择「液态玻璃」即可预览。点击「放弃」恢复原样，点击「保存」后，已打开的扩展弹窗和新标签页也会更新。主题可以跟随系统，或固定为浅色、深色。原有壁纸和快捷入口会保留。

液态玻璃默认关闭，与主站的主题设置相互独立。浅色和深色使用中性底色。弹窗图标与操作按钮、外观页的分段选择器和保存按钮、新标签页搜索框会按需加载扩展内置的 [Liquid Glass UI](https://liquidglass.onemorethink.dev/docs) 绘制层。未启用 WebGL2 时，控件仍可使用。系统要求减少透明度、提高对比度或强制配色时，扩展关闭玻璃绘制并使用实色面板。

绘制层采用上游 [ce60ac1](https://github.com/bilalgursen/liquid-glass/tree/ce60ac1563d41a28db965233eeb793e6608b7774/src/components/liquid-glass) 的 `GlassLayer`、`GlassLens` 及其引擎。源码保留在 `src/components/liquid-glass/`，扩展侧的适配放在 `src/components/LiquidGlass.tsx`。安装包包含[上游 MIT 许可](public/liquid-glass-LICENSE.txt)。

## 权限与数据

权限以 [manifest.json](manifest.json) 为准：storage、tabs、scripting、bookmarks、notifications、alarms、offscreen，以及用于网页提取、连接实例和 AI 服务的 HTTP/HTTPS 访问。

API Key 以**未加密**形式保存在 `chrome.storage.local`。请保护浏览器配置目录，不要共享含密钥的备份。使用 AI 时，网页数据会发送到你配置的 AI 服务；保存、同步或上传快照时，数据会发送到 MarkVault 实例。新书签默认公开，保存前请核对可见性。

## 本地开发

需要 Node.js 22.12+（推荐 24，见 `.nvmrc`）和 pnpm 12.4.2。

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
```

| 命令 | 用途 |
| --- | --- |
| `pnpm dev` | 启动开发服务，从扩展管理页加载 `dist/` |
| `pnpm typecheck` | 检查 TypeScript 类型 |
| `pnpm build` | 类型检查、构建，并生成 ZIP 和 SHA-256 |
| `pnpm build:only` | 只构建 `dist/`，不生成安装包 |
| `pnpm icons` | 重新生成浏览器图标 |

## 发布

CI 会在每次推送和 PR 时构建。推送到 `main` 时，如果 `package.json` 与 `manifest.json` 的版本还没有对应标签，CI 会创建 `v<版本>` 并发布 GitHub Release，附带 `markvault-extension-chrome.zip` 和 `checksums.sha256`。Release 说明会列出上一个标签以来的全部提交。已有标签不会被移动，因此每个版本只能发布一次。

也可以手动发布：同步递增两个版本文件，依赖有变化时更新锁文件，执行 `pnpm typecheck` 和 `pnpm build`，然后推送匹配的标签：

```bash
git tag v0.1.0
git push origin v0.1.0
```

版本从 `0.1.0` 起步，按功能拆分提交，准备发布时再统一递增末段（`0.1.1`、`0.1.2`……）。沿用已发布版本的普通提交推送到 `main` 时，CI 仍会构建和测试，跳过发布。每段必须是 0–65535 的整数，且不能有前导零。

## 许可证

[CC BY-NC 4.0](LICENSE)，与 [MarkVault](https://github.com/xinmang/MarkVault) 使用同一许可证。扩展源自 [ai-tmarks/tmarks](https://github.com/ai-tmarks/tmarks)，保留 TMarks Team 署名。第三方依赖遵循各自许可证。
