import os, sys, base64, threading, cv2, numpy as np
import win32gui, win32con
import webview
sys.path.append(os.path.abspath(os.path.dirname(__file__)))
from db import Database
from window_capture import list_windows as wc_list_windows, capture_any as wc_capture_any, get_active_window as wc_active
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
            img = wc_capture_any(target, roi=roi)
            self.db.log('INFO', f'capture_window: ok target="{target}" roi={roi}')
            return img_to_data_url(img)
        except Exception as e:
            try:
                self.db.log('ERROR', f'capture_window failed: {e}')
            except Exception:
                pass
            return None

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
        cv2.imwrite(file_path, crop)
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
            self.db.log(str(type).upper(), str(message))
            return True
        except Exception:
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
    webview.start(set_icon)

if __name__ == '__main__':
    main()
