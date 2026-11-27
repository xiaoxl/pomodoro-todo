# FocusTray — Windows 11 托盘番茄钟 & Todo

基于 **Tauri v2 (Rust) + React + TypeScript + SQLite** 构建的轻量级 Windows 11 桌面专注工具。

## 功能特性

- **系统托盘常驻 & 贴边弹窗**：左键托盘图标在任务栏上方弹出小窗，失焦自动隐藏（支持一键固定），右键快捷开始/暂停/重置/退出，悬停显示实时倒计时。
- **Rust 后端权威计时器**：`tokio` 后台驱动计时，不依赖前端 `setInterval`，不漂移；支持专注 / 短休 / 长休与自动轮次。
- **开始 & 结束提醒**：Windows 原生 Toast 通知 + 柔和提示音 + 结束时自动弹出小窗，支持一键标记当前绑定的 Todo 完成。
- **本地 SQLite（Local-First 同步就绪）**：数据保存在 `%APPDATA%/com.focustray.app/focustray.db`，已预留 `UUID / updated_at / deleted_at / dirty` 字段及 [`TodoSyncProvider`](src-tauri/src/sync.rs) 接口，后续可直接接入 Cloudflare D1 或 Google Tasks。
- **Windows 11 现代质感**：支持 Acrylic 毛玻璃、浅色/深色自动切换、圆角无边框小窗。

## Windows 11 本地运行与打包

前置条件：[Node.js 22+](https://nodejs.org/)、[Rust](https://rustup.rs/)、Visual Studio C++ Build Tools（Windows 11 自带 WebView2）。

```bash
# 安装依赖
npm install

# 开发模式运行（启动托盘小窗）
npm run tauri dev

# 打包为 Windows 安装包 (.exe / .msi)
npm run tauri build
```

也可以直接推送到 GitHub，通过内置的 `.github/workflows/build-windows.yml` 自动在云端构建 Windows 安装包并下载。

## 部署 Cloudflare Workers + D1 云同步（免费、永不休眠）

`sync-worker/` 目录内置了完整的云同步服务端，支持 Win11 / Android / iPhone 三端共用：

```bash
cd sync-worker
npm install

# 1. 创建免费 D1 数据库（把输出的 database_id 填入 sync-worker/wrangler.toml）
npx wrangler d1 create focustray-db

# 2. 初始化表结构
npm run db:init:remote

# 3. 设置个人访问密钥（自定义一串高强度密码）
npx wrangler secret put SYNC_TOKEN

# 4. 部署 Worker
npm run deploy
```

部署完成后，打开 FocusTray 的 **偏好设置 → Cloudflare D1 云同步**，填入 Worker 地址和 `SYNC_TOKEN`，点击「测试连接」并开启自动同步即可。
