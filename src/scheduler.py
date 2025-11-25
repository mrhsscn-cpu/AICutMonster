import time
import threading
from src.window_capture import capture
from src.recognition import Recognizer
from src.human_clicker import HumanClicker
from src.cursor_offset import CursorOffset

class Scheduler:
    def __init__(self, db, window_title, on_log=None, interval_ms=20):
        self.db = db
        self.window_title = window_title
        self.on_log = on_log or (lambda m: None)
        self.interval_ms = interval_ms
        self.thread = None
        self.running = False
        use_gpu_global = (self.db.get_config("use_gpu_global", "0") == "1")
        use_gpu_templates = use_gpu_global or (self.db.get_config("use_gpu_templates", "0") == "1")
        use_gpu_cursor = use_gpu_global or (self.db.get_config("use_gpu_cursor", "0") == "1")
        self.auto_mode = (self.db.get_config("use_gpu_auto", "0") == "1")
        self.auto_on = False
        try:
            self.auto_up = float(self.db.get_config("auto_gpu_threshold_up", "25"))
            self.auto_down = float(self.db.get_config("auto_gpu_threshold_down", "15"))
        except Exception:
            self.auto_up, self.auto_down = 25.0, 15.0
        self.recognizer_templates_cpu = Recognizer(use_gpu=False)
        self.recognizer_templates_gpu = Recognizer(use_gpu=True)
        self.recognizer_cursor_cpu = Recognizer(use_gpu=False)
        self.recognizer_cursor_gpu = Recognizer(use_gpu=True)
        self.recognizer_templates = self.recognizer_templates_gpu if use_gpu_templates else self.recognizer_templates_cpu
        self.recognizer_cursor = self.recognizer_cursor_gpu if use_gpu_cursor else self.recognizer_cursor_cpu
        self.clicker = HumanClicker()
        cursor_tpls = [row[3] for row in self.db.get_templates("cursor")]
        self.cursor_offset_cpu = CursorOffset(self.recognizer_cursor_cpu, cursor_tpls)
        self.cursor_offset_gpu = CursorOffset(self.recognizer_cursor_gpu, cursor_tpls)

    def start(self):
        if self.thread and self.thread.is_alive():
            return
        self.running = True
        self.thread = threading.Thread(target=self._loop, daemon=True)
        self.thread.start()

    def stop(self):
        self.running = False
        if self.thread:
            self.thread.join(timeout=1.5)

    def _loop(self):
        while self.running:
            t0 = time.time()
            try:
                roi_conf = self.db.get_templates("confirm")
                roi = None
                templates = []
                threshold = 0.85
                for row in roi_conf:
                    fp = row[3]
                    thr = row[4]
                    rx, ry, rw, rh = row[5], row[6], row[7], row[8]
                    if fp:
                        templates.append(fp)
                    if thr is not None:
                        threshold = max(threshold, thr)
                    if rx is not None and ry is not None and rw is not None and rh is not None:
                        roi = (rx, ry, rw, rh)
                img = capture(self.window_title, roi=roi)
                if self.auto_mode:
                    rec_tmpl = self.recognizer_templates_gpu if self.auto_on else self.recognizer_templates_cpu
                else:
                    rec_tmpl = self.recognizer_templates
                res = rec_tmpl.match(img, templates, roi=None, threshold=threshold)
                if res:
                    if self.auto_mode:
                        cur_off = self.cursor_offset_gpu if self.auto_on else self.cursor_offset_cpu
                    else:
                        cur_off = self.cursor_offset_gpu if (self.recognizer_cursor is self.recognizer_cursor_gpu) else self.cursor_offset_cpu
                    off = cur_off.calibrate(img)
                    rx, ry, rw, rh = res["rect"]
                    cx = rx + rw // 2 - off[0]
                    cy = ry + rh // 2 - off[1]
                    self.clicker.move_and_click(cx, cy)
                    self.db.log("INFO", f"点击:{res['template']} score={res['score']:.3f}")
                    self.on_log(f"点击 {res['template']} 分数 {res['score']:.3f}")
                else:
                    full_img = capture(self.window_title, roi=None)
                    res2 = rec_tmpl.match(full_img, templates, roi=None, threshold=threshold)
                    if res2:
                        if self.auto_mode:
                            cur_off = self.cursor_offset_gpu if self.auto_on else self.cursor_offset_cpu
                        else:
                            cur_off = self.cursor_offset_gpu if (self.recognizer_cursor is self.recognizer_cursor_gpu) else self.cursor_offset_cpu
                        off = cur_off.calibrate(full_img)
                        rx, ry, rw, rh = res2["rect"]
                        cx = rx + rw // 2 - off[0]
                        cy = ry + rh // 2 - off[1]
                        self.clicker.move_and_click(cx, cy)
                        self.db.log("INFO", f"降级点击:{res2['template']} score={res2['score']:.3f}")
                        self.on_log(f"降级点击 {res2['template']} 分数 {res2['score']:.3f}")
            except Exception as e:
                self.db.log("ERROR", str(e))
                self.on_log(str(e))
            dt = (time.time() - t0) * 1000.0
            if self.auto_mode:
                if not self.auto_on and dt > self.auto_up:
                    self.auto_on = True
                    self.db.log("INFO", f"GPU自动: 开启 (dt={dt:.1f}ms)")
                elif self.auto_on and dt < self.auto_down:
                    self.auto_on = False
                    self.db.log("INFO", f"GPU自动: 关闭 (dt={dt:.1f}ms)")
            wait_ms = max(0.0, self.interval_ms - dt)
            time.sleep(wait_ms / 1000.0)

