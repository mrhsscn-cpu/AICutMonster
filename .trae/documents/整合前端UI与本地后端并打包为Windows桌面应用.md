## 现状与目标
- 现状：前端为 Vite+React 单页（index.html、index.tsx、App.tsx 等），模板/校准/日志均为前端内存与占位图，未连接本地后端；样式依赖 Tailwind CDN；窗口列表为模拟数据。
- 后端：已具备窗口截图、模板匹配、偏移校准、人类化点击、调度器与SQLite。
- 目标：在本地进程内完成 UI ↔ 后端的零网络整合，提供真实截图、SQLite 模板管理、调度器控制与日志回传，最终打包为离线 Windows exe。

## 整合方案选型
- UI承载：使用 PyWebView + 本地构建的前端静态资源（Vite build），让 React UI 在 WebView2 渲染，Python 作为主进程。
- 进程通信：使用 PyWebView 暴露 `window.pywebview.api` 方法供前端调用；Python 反向推送日志通过 `evaluate_js` 或前端定时拉取。
- 资源与依赖：移除 CDN importmap，改为本地打包资源；Tailwind 改为预编译 CSS 文件 `index.css` 引入。

## 前端改造
- 依赖本地化：
  - 移除 `index.html:28` importmap 与 `https://cdn.tailwindcss.com`，改为引入本地 `index.css`（Tailwind 预编译产物）。
  - 使用 Vite 构建生成 `dist`，确保 React/Lucide 等均被打包。
- 接口对接：将内存/模拟数据改为后端 API 调用（`window.pywebview.api.*`）：
  - `App.tsx:86` 刷新窗口 → `api.list_windows()` 返回真实窗口列表（标题/句柄）。
  - 绑定窗口 → 记录窗口标题或句柄，供后端使用。
  - 模板增删改查：
    - 列表 → `api.get_templates(category)`
    - 新建 → `CaptureModal` 保存裁剪区域与生成图片；调用 `api.save_template({...})` 将文件存储到 `app/assets/...` 并写入 SQLite。
    - 删除 → `api.delete_template(id)`
  - 截图来源：`CaptureModal` 刷新截图 → 调用 `api.capture_window(title, roi?)` 返回当前帧的 base64 PNG 或本地文件路径。
  - 调度器控制：F5 开关 → `api.start_scheduler({ title, use_gpu })` / `api.stop_scheduler()`；状态显示通过 `api.get_status()` 或前端事件回传。
  - 日志回传：前端定时 `api.get_logs(since_id?)` 拉取增量，或由后端 `evaluate_js('window.onLog(...)')` 推送。

## 后端 API 桥接（Python）
- 新增桥接类（例如 `WebAPI`）暴露方法：
  - `list_windows(): [{title, hwnd}]`
  - `capture_window(title, roi): {data_url}` 或 `{path}`
  - `get_templates(category): [{id,name,file_path,threshold,roi,...}]`
  - `save_template(payload): 写文件+落库`
  - `delete_template(id): 落库`
  - `start_scheduler({title,use_gpu})` / `stop_scheduler()`
  - `get_logs(since?): [{id,ts,level,message}]`
  - `set_config(key,value)` / `get_config(key)`
- WebView 创建：启动时加载 `dist/index.html`，并将 `WebAPI` 通过 `pywebview.api` 暴露；持有调度器实例与数据库实例。

## 截图与模板流
- `CaptureModal.tsx:435` 刷新截图：改为 `api.capture_window(boundWindow.title)`，返回当前帧；前端以 `img src` 显示。
- 保存模板：前端输出 `selectionRect` 与（可选）`polyPoints` + 模板名称；后端将 ROI、阈值默认值写入 SQLite，并存储图片到 `app/assets/templates/...`；`App.tsx:122` 调用后端而非本地数组。

## 调度器控制与日志
- 启动：`api.start_scheduler` 内部基于当前窗口标题构造 `Scheduler`，读取 SQLite 获取 confirm 类模板与 cursor 类模板；运行时：ROI 优先匹配→点击→日志。
- 日志：后端统一写入 `logs` 表，并通过 `get_logs` 提供增量；前端 `logs` 页展示。
- 状态与错误恢复：后端保持原有降级匹配、异常记录；前端在 Toast/日志显示。

## 安全与性能
- 完全本地，无网络；真实鼠标事件，不注入、不Hook。
- ROI 配置走 SQLite，避免全屏匹配；`use_gpu` 通过配置切换。
- 调度器节拍 `interval_ms` 可从 `system_config` 获取；前端暴露调整入口（可选）。

## 打包方案
- 前端：`npm run build` 生成 `dist` 静态资源。
- 后端：`pyinstaller --noconsole --onefile --name Auto封妖 --add-data "dist;dist" --add-data "app/assets;app/assets" webview_entry.py`（`webview_entry.py` 创建 WebView 并暴露 API）。
- 依赖：使用当前 `requirements.txt`，确保 `pywebview` 加入；OpenCV CUDA 可选需自行构建。

## 验证清单
- 绑定窗口后，`CaptureModal` 显示真实截图；保存后模板写入 SQLite 并文件落地。
- 模板列表显示来自 SQLite；删除同步落库与文件。
- F5 启动后，日志页实时出现匹配与点击记录；失败降级全屏匹配可见。
- 断网环境下，UI完整渲染，无任何外部请求；exe 启动无延迟。

请确认以上整合方案，我将按该方案进行代码改造（前端接口替换、本地化构建、Python API桥接与打包配置），并在完成后提供可运行的 exe 与使用说明。