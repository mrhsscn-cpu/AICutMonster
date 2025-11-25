import os, sys, base64, threading, cv2, numpy as np
import webview
sys.path.append(os.path.abspath(os.path.dirname(__file__)))
from db import Database
from window_capture import list_windows as wc_list_windows, capture as wc_capture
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
        wins = wc_list_windows()
        return [{'id': str(hwnd), 'name': title, 'hwnd': str(hwnd)} for hwnd, title in wins]

    def capture_window(self, title, roi=None):
        if not title:
            return None
        img = wc_capture(title, roi=roi)
        return img_to_data_url(img)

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

def main():
    api = WebAPI()
    try:
        w = int(api.get_config('window_width', '1350'))
        h = int(api.get_config('window_height', '900'))
    except Exception:
        w, h = 1350, 900
    base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'frontend'))
    index_path = os.path.abspath(os.path.join(base_dir, 'dist', 'index.html'))
    if not os.path.exists(index_path):
        index_path = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'dist', 'index.html'))
    if hasattr(sys, '_MEIPASS'):
        mp = os.path.join(sys._MEIPASS, 'frontend', 'dist', 'index.html')
        if os.path.exists(mp):
            index_path = mp
    # icon path
    icon_path = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'assets', 'icon.ico'))
    if not os.path.exists(icon_path):
        icon_path = None
    wnd = webview.create_window('自动封妖', index_path, js_api=api, width=w, height=h, resizable=True, icon=icon_path)
    webview.start()

if __name__ == '__main__':
    main()
