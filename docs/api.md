# 后端 API 说明

- `list_windows()` → `[{ id, name, hwnd }]`
- `get_active_window()` → `{ id, name, hwnd } | null`
- `capture_window(target, roi?)` → `data:image/png;base64,... | null`
- `get_templates(category)` → 模板列表
- `save_template(name, category, data_url, rect, points?, threshold?)` → `bool`
- `delete_template(tpl_id)` → `bool`
- `start_scheduler(title)` / `stop_scheduler()` → `bool`
- `get_logs(since_id?, limit?)` → 日志列表
- `set_config(key, value)` / `get_config(key, default?)` → 配置读写
- `log(type, message)` → `bool`
- `ping()` → `{ ok, ts }`
- `has_native_capture_support(target)` → `bool`

# 前端交互要点
- 桥接对象：`window.pywebview.api`
- 错误处理：前端捕获异常并提示，不影响页面交互
