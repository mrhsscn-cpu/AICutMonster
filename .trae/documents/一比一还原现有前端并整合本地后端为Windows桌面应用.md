## 目标与原则
- 采用你提供的现有前端（index.html、index.tsx、App.tsx、components/*）进行一比一还原，不改视觉与交互，仅替换数据来源与后端调用。
- 保持完全本地化，无网络依赖；打包为Windows可执行文件（exe）。

## 前端改造（保留UI不变）
- 保留组件：`App.tsx`、`components/CaptureModal.tsx`、`components/Toast.tsx`、`components/Tooltip.tsx`，仅替换数据源与事件处理逻辑为本地API：
  - 窗口列表：将 `MOCK_WINDOWS` 替换为 `window.pywebview.api.list_windows()` 返回真实窗口标题与句柄。
  - 截图捕获：`CaptureModal` 加载绑定窗口的实时截图，改为调用 `api.capture_window(title)` 返回 `data:image/png;base64,...`。
  - 模板CRUD：`api.get_templates(category)`、`api.save_template(name, category, dataUrl, rect, points, threshold)`、`api.delete_template(id)` 与SQLite打通；保持列表UI不变。
  - 调度器控制：F5 启动/停止改为 `api.start_scheduler({title})` / `api.stop_scheduler()`；日志页定时 `api.get_logs(since)` 拉取增量。
  - GPU开关：在顶栏保留当前样式位置，按钮调用 `api.set_config('use_gpu_*','1/0')`；自动模式与阈值通过配置项映射。
- 依赖本地化：去除 `index.html` 的 importmap/CDN（React/lucide/tailwind），改为本地打包：
  - 保持Tailwind样式不变，使用CLI编译生成 `index.css` 并在 `index.html` 引入。
- 构建兼容Node 16：将Vite与相关插件降级到Node 16支持的版本（Vite 4.x、@vitejs/plugin-react 3.x），保留现有代码结构；或可选升级Node至≥18。

## 后端桥接（本地API）
- WebView入口：`src/webview_app.py` 加载 `dist/index.html` 并暴露API（保持已实现）：
  - `list_windows`、`capture_window`
  - `get_templates`、`save_template`（裁剪并存储到 `app/assets/templates/...`）、`delete_template`
  - `start_scheduler`、`stop_scheduler`、`get_logs`、`set_config`/`get_config`
- 调度器：保持已实现的实时循环、ROI优先匹配、降级全屏、鼠标偏移、人类化点击；支持全局/模板/鼠标/自动GPU模式与上下阈值。

## 打包与运行
- 前端构建：`npm install`（兼容Node 16的版本）→ `npm run build` 生成 `dist/`。
- 桌面运行（开发）：`python src/webview_app.py` 启动WebView桌面壳，UI为你提供的前端一比一还原。
- Windows打包：`pyinstaller --noconsole --onefile --name Auto封妖 --add-data "dist;dist" --add-data "app/assets;app/assets" src/webview_app.py` 生成单文件exe。

## 验证用例
- 绑定窗口后，`CaptureModal` 显示真实截图，保存模板后列表与SQLite一致。
- F5 启动调度器，日志页实时显示匹配与点击；自动GPU模式在耗时跨阈值时切换并记录日志。
- 断网条件下完整运行，无外部请求。

## 兼容性与风险控制
- Node 16环境：优先采用Vite 4.x降级方案，保证构建成功；若你允许，我也可以升级Node至≥18保持现有依赖。
- CUDA可选：若本机OpenCV不含CUDA，GPU开关自动回退CPU但不影响功能。

## 交付
- 完成前端一比一整合与本地API接入、构建与打包配置、实际运行验证；提供exe与使用说明。