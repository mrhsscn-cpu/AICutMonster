import os, sys, base64, threading, cv2, numpy as np
import win32gui, win32con
import ctypes
from ctypes import wintypes
import webview
sys.path.append(os.path.abspath(os.path.dirname(__file__)))
from db import Database
from window_capture import list_windows as wc_list_windows, capture_any as wc_capture_any, get_active_window as wc_active, has_native_capture_support as wc_support
from scheduler import Scheduler

def img_to_data_url(img_bgr):
    _, buf = cv2.imencode('.png', img_bgr)
    b64 = base64.b64encode(buf.tobytes()).decode('ascii')
    return 'data:image/png;base64,' + b64

def ensure_dir(path):
    os.makedirs(path, exist_ok=True)

class WebAPI:
    def __init__(self):
        self.db = Database(os.path.join(os.path.dirname(__file__), 'app.db'))
        self.db.init_schema()
        self.scheduler = None
        self.lock = threading.Lock()
        self._hotkeys_thread = None

    def list_windows(self):
        print('[API] list_windows invoked', flush=True)
        wins = wc_list_windows()
        try:
            self.db.log('INFO', f'list_windows: enumerated {len(wins)} windows')
            sample = ', '.join([f'{title}({hwnd})' for hwnd, title in wins[:5]])
            if sample:
                self.db.log('INFO', f'list_windows sample: {sample}')
        except Exception:
            pass
        try:
            print(f"[API] list_windows count={len(wins)}", flush=True)
            if wins:
                print('[API] list_windows sample: ' + ', '.join([f'{t}({h})' for h, t in wins[:5]]), flush=True)
        except Exception:
            pass
        return [{'id': str(hwnd), 'name': title, 'hwnd': str(hwnd)} for hwnd, title in wins]

    def get_active_window(self):
        aw = wc_active()
        if aw:
            try:
                self.db.log('INFO', f'active_window: {aw.get("title")}({aw.get("hwnd")}) pid={aw.get("pid")}')
            except Exception:
                pass
            return {'id': str(aw['hwnd']), 'name': aw['title'], 'hwnd': str(aw['hwnd'])}
        try:
            self.db.log('WARNING', 'active_window: none')
        except Exception:
            pass
        return None

    def capture_window(self, target, roi=None):
        if not target:
            self.db.log('ERROR', 'capture_window: empty title')
            return None
        try:
            from window_capture import capture_any_detailed as wc_capture_d
            res = wc_capture_d(target, roi=roi)
            if res.get('error'):
                self.db.log('ERROR', f'capture_window failed method={res.get("method")} elapsed={res.get("elapsed_ms"):.1f}ms err={res.get("error")} window={res.get("window")}')
                return None
            img = res.get('image')
            self.db.log('INFO', f'capture_window: ok method={res.get("method")} elapsed={res.get("elapsed_ms"):.1f}ms target="{target}" roi={roi}')
            return img_to_data_url(img)
        except Exception as e:
            try:
                self.db.log('ERROR', f'capture_window exception: {e}')
            except Exception:
                pass
            return None

    def has_native_capture_support(self, target):
        try:
            return bool(wc_support(target))
        except Exception:
            return False

    def capture_window_ex(self, target, roi=None):
        if not target:
            try: self.db.log('ERROR', 'capture_window_ex: empty target')
            except Exception: pass
            return {'ok': False, 'error': 'empty target'}
        try:
            from window_capture import capture_any_detailed as wc_capture_d
            res = wc_capture_d(target, roi=roi)
            if res.get('error'):
                try: self.db.log('ERROR', f'capture_window_ex failed method={res.get("method")} elapsed={res.get("elapsed_ms"):.1f}ms err={res.get("error")} window={res.get("window")}')
                except Exception: pass
                return {'ok': False, 'error': str(res.get('error')), 'method': res.get('method')}
            img = res.get('image')
            return {'ok': True, 'data_url': img_to_data_url(img), 'method': res.get('method'), 'elapsed_ms': res.get('elapsed_ms')}
        except Exception as e:
            try: self.db.log('ERROR', f'capture_window_ex exception: {e}')
            except Exception: pass
            return {'ok': False, 'error': str(e)}

    def get_templates(self, category):
        rows = self.db.get_templates(category)
        out = []
        for row in rows:
            tpl_id, name, category, file_path, thr, rx, ry, rw, rh = row
            out.append({'id': tpl_id, 'name': name, 'category': category, 'file_path': file_path, 'match_threshold': thr, 'roi_x': rx, 'roi_y': ry, 'roi_w': rw, 'roi_h': rh})
        return out

    def save_template(self, name, category, data_url, rect, points=None, threshold=0.85):
        if not name or not category or not data_url or not rect:
            return False
        comma = data_url.find(',')
        b64 = data_url[comma+1:]
        raw = base64.b64decode(b64)
        img_arr = np.frombuffer(raw, dtype=np.uint8)
        img = cv2.imdecode(img_arr, cv2.IMREAD_COLOR)
        x, y, w, h = rect['x'], rect['y'], rect['width'], rect['height']
        x = max(0, x); y = max(0, y); w = max(1, w); h = max(1, h)
        crop = img[y:y+h, x:x+w]
        rel_dir = os.path.join(os.path.dirname(__file__), '..', 'assets', 'templates', category)
        ensure_dir(rel_dir)
        safe_name = ''.join(c for c in name if c.isalnum() or c in ('_', '-')).strip()
        file_path = os.path.join(rel_dir, safe_name + '.png')
        mask_path = None
        selection_type = 'rect'
        points_json = None
        if points and isinstance(points, list) and len(points) >= 3:
            selection_type = 'poly'
            rel_points = []
            for p in points:
                rx = float(p['x']) - float(x)
                ry = float(p['y']) - float(y)
                rel_points.append([rx, ry])
            mask = np.zeros((h, w), dtype=np.uint8)
            pts_int = np.array(rel_points, dtype=np.float32)
            cv2.fillPoly(mask, [pts_int.astype(np.int32)], 255)
            masked = crop.copy()
            masked[mask==0] = 0
            cv2.imwrite(file_path, masked)
            mask_path = os.path.join(rel_dir, safe_name + '_mask.png')
            cv2.imwrite(mask_path, mask)
            import json
            points_json = json.dumps(points)
        else:
            cv2.imwrite(file_path, crop)
        try:
            if points_json or mask_path:
                self.db.insert_template_ext(name, category, file_path, threshold, rect['x'], rect['y'], rect['width'], rect['height'], mask_path=mask_path, selection_type=selection_type, points_json=points_json)
            else:
                self.db.insert_template(name, category, file_path, threshold, rect['x'], rect['y'], rect['width'], rect['height'])
        except Exception:
            self.db.insert_template(name, category, file_path, threshold, rect['x'], rect['y'], rect['width'], rect['height'])
        return True

    def delete_template(self, tpl_id):
        row = self.db.get_template_by_id(tpl_id)
        if not row:
            return False
        file_path = row[3]
        if file_path and os.path.exists(file_path):
            try: os.remove(file_path)
            except Exception: pass
        self.db.delete_template(tpl_id)
        return True

    def start_scheduler(self, title):
        with self.lock:
            if self.scheduler: return True
            def on_log(msg): self.db.log('INFO', msg)
            self.scheduler = Scheduler(db=self.db, window_title=title, on_log=on_log)
            threading.Thread(target=self.scheduler.start, daemon=True).start()
            return True

    def stop_scheduler(self):
        with self.lock:
            if self.scheduler:
                self.scheduler.stop()
                self.scheduler = None
        return True

    def get_logs(self, since_id=0, limit=200):
        return self.db.get_logs_since(since_id, limit)

    def set_config(self, key, value):
        self.db.set_config(key, str(value)); return True

    def get_config(self, key, default=None):
        return self.db.get_config(key, default)

    def log(self, type, message):
        try:
            t = str(type).upper()
            msg = str(message)
            print(f"[LOG] {t}: {msg}", flush=True)
            self.db.log(t, msg)
            return True
        except Exception:
            return False

    def get_all_configs(self):
        try:
            return self.db.get_all_configs()
        except Exception:
            return {}

    def set_configs(self, items):
        try:
            if isinstance(items, dict):
                for k, v in items.items():
                    self.db.set_config(str(k), str(v))
                return True
            return False
        except Exception:
            return False

    def start_scheduler_for_bound(self):
        with self.lock:
            if self.scheduler:
                return True
            title = self.db.get_config('bound_window_target', None)
            if not title:
                return False
            def on_log(msg): self.db.log('INFO', msg)
            self.scheduler = Scheduler(db=self.db, window_title=title, on_log=on_log)
            threading.Thread(target=self.scheduler.start, daemon=True).start()
            return True

    def toggle_scheduler_for_bound(self):
        with self.lock:
            if self.scheduler:
                self.scheduler.stop()
                self.scheduler = None
                try: self.db.log('INFO','scheduler stopped (hotkey)')
                except Exception: pass
                return {'ok': True, 'state': 'stopped'}
        title = self.db.get_config('bound_window_target', None)
        if not title:
            try: self.db.log('ERROR','scheduler start failed: no bound target')
            except Exception: pass
            return {'ok': False, 'error': 'no bound target'}
        ok = self.start_scheduler_for_bound()
        if ok:
            try: self.db.log('INFO','scheduler started (hotkey)')
            except Exception: pass
        return {'ok': bool(ok), 'state': 'running' if ok else 'error'}

    def capture_bound_window_background(self):
        try:
            target = self.db.get_config('bound_window_target', None)
            if not target:
                return {'ok': False, 'error': 'no bound target'}
            from window_capture import capture_any_detailed as wc_capture_d
            res = wc_capture_d(target)
            if res.get('error'):
                try: self.db.log('ERROR', f'bg capture failed: {res.get("error")}')
                except Exception: pass
                return {'ok': False, 'error': str(res.get('error')), 'method': res.get('method')}
            img = res.get('image')
            data_url = img_to_data_url(img)
            self.db.set_config('last_capture_data_url', data_url)
            self.db.set_config('last_capture_ts', str(int(cv2.getTickCount())))
            try: self.db.log('INFO', f'bg capture ok method={res.get("method")} elapsed={res.get("elapsed_ms"):.1f}ms')
            except Exception: pass
            return {'ok': True, 'method': res.get('method'), 'elapsed_ms': res.get('elapsed_ms')}
        except Exception as e:
            try: self.db.log('ERROR', f'bg capture exception: {e}')
            except Exception: pass
            return {'ok': False, 'error': str(e)}

    def register_global_hotkeys(self):
        if self._hotkeys_thread:
            return True
        VK_F5 = 0x74
        VK_F9 = 0x78
        MOD_NONE = 0x0000
        WM_HOTKEY = 0x0312
        user32 = ctypes.windll.user32
        def worker():
            user32.RegisterHotKey(None, 1, MOD_NONE, VK_F5)
            user32.RegisterHotKey(None, 2, MOD_NONE, VK_F9)
            msg = wintypes.MSG()
            while True:
                res = user32.GetMessageW(ctypes.byref(msg), None, 0, 0)
                if res == 0:
                    break
                if msg.message == WM_HOTKEY:
                    if msg.wParam == 1:
                        self.toggle_scheduler_for_bound()
                    elif msg.wParam == 2:
                        self.capture_bound_window_background()
        t = threading.Thread(target=worker, daemon=True)
        t.start()
        self._hotkeys_thread = t
        try:
            self.db.log('INFO','global hotkeys registered (F5 run, F9 capture)')
        except Exception:
            pass
        return True

    def get_hotkey_status(self):
        try:
            ok = self._hotkeys_thread is not None
            print(f"[LOG] INFO: hotkey_status registered={ok}", flush=True)
            return {'registered': ok}
        except Exception:
            return {'registered': False}

    def restart_as_admin(self):
        try:
            import ctypes
            exe = sys.executable
            args = os.path.abspath(__file__)
            ctypes.windll.shell32.ShellExecuteW(None, "runas", exe, f'"{args}"', None, 1)
            try:
                self.db.log('INFO', 'restart_as_admin invoked')
            except Exception:
                pass
            return True
        except Exception as e:
            try:
                self.db.log('ERROR', f'restart_as_admin failed: {e}')
            except Exception:
                pass
            return False

    def ping(self):
        try:
            print('[API] ping', flush=True)
            self.db.log('INFO', 'ping')
        except Exception:
            pass
        return {'ok': True, 'ts': int(cv2.getTickCount())}

def main():
    api = WebAPI()
    try:
        always_admin = api.get_config('always_admin', '0') == '1'
        if always_admin and not ctypes.windll.shell32.IsUserAnAdmin():
            exe = sys.executable
            args = os.path.abspath(__file__)
            try:
                ctypes.windll.shell32.ShellExecuteW(None, "runas", exe, f'"{args}"', None, 1)
                os._exit(0)
            except Exception:
                pass
    except Exception:
        pass
    try:
        w = int(api.get_config('window_width', '1350'))
        h = int(api.get_config('window_height', '900'))
    except Exception:
        w, h = 1350, 900
    # prefer root dist, fallback to app/frontend/dist
    root_dist = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'dist', 'index.html'))
    app_dist = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'frontend', 'dist', 'index.html'))
    index_path = root_dist if os.path.exists(root_dist) else app_dist
    try:
        api.db.log('INFO', f'index_path: {index_path}')
    except Exception:
        pass
    if hasattr(sys, '_MEIPASS'):
        mp = os.path.join(sys._MEIPASS, 'frontend', 'dist', 'index.html')
        if os.path.exists(mp):
            index_path = mp
            try:
                api.db.log('INFO', f'_MEIPASS index_path: {index_path}')
            except Exception:
                pass
    icon_path = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'assets', 'icon.ico'))
    if not os.path.exists(icon_path):
        icon_path = None
    try:
        wnd = webview.create_window('自动封妖', index_path, js_api=api, width=w, height=h, resizable=True, icon=icon_path)
        try:
            api.db.log('INFO', f'window created with icon: {bool(icon_path)}')
        except Exception:
            pass
    except TypeError:
        wnd = webview.create_window('自动封妖', index_path, js_api=api, width=w, height=h, resizable=True)
        try:
            api.db.log('WARNING', 'pywebview icon arg unsupported; created without icon')
        except Exception:
            pass

    def set_icon():
        if not icon_path:
            try:
                api.db.log('WARNING', 'no icon path available')
            except Exception:
                pass
            return
        hwnd = win32gui.FindWindow(None, '自动封妖')
        if not hwnd:
            try:
                api.db.log('ERROR', 'set_icon: hwnd not found')
            except Exception:
                pass
            return
        hicon_big = win32gui.LoadImage(0, icon_path, win32con.IMAGE_ICON, 0, 0, win32con.LR_LOADFROMFILE | win32con.LR_DEFAULTSIZE)
        if hicon_big:
            win32gui.SendMessage(hwnd, win32con.WM_SETICON, 1, hicon_big)
            win32gui.SendMessage(hwnd, win32con.WM_SETICON, 0, hicon_big)
            try:
                api.db.log('INFO', 'set_icon: applied WM_SETICON')
            except Exception:
                pass
    try:
        api.register_global_hotkeys()
    except Exception:
        pass
    webview.start(set_icon)

if __name__ == '__main__':
    main()
