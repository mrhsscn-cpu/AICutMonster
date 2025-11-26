import time
from window_capture import capture_any_detailed as wc_capture_d
from recognition import Recognizer
from human_clicker import HumanClicker

class Scheduler:
    def __init__(self, db, window_title, on_log=None, interval_ms=20):
        self.db = db
        self.window_title = window_title
        self.on_log = on_log
        self.interval = interval_ms/1000.0
        self.running = False
        self.clicker = HumanClicker()
        self.rec_cpu = Recognizer(use_gpu=False)
        self.rec_gpu = Recognizer(use_gpu=True)

    def start(self):
        self.running = True
        self._loop()

    def stop(self):
        self.running = False

    def _choose_recognizer(self):
        auto = self.db.get_config('use_gpu_auto', '0') == '1'
        if auto:
            return None
        if self.db.get_config('use_gpu_global', '0') == '1':
            return self.rec_gpu
        return self.rec_cpu

    def _loop(self):
        last = time.time()
        while self.running:
            try:
                res = wc_capture_d(self.window_title)
                if res.get('error') or res.get('image') is None:
                    if self.on_log: self.on_log(f"capture failed: {res.get('error')} method={res.get('method')}")
                    time.sleep(self.interval)
                    continue
                frame = res.get('image')
            except Exception as e:
                if self.on_log: self.on_log(f"capture exception: {e}")
                time.sleep(self.interval)
                continue
            rec = self._choose_recognizer()
            if rec is None:
                t0 = time.time()
                m = self.rec_cpu.match(frame, self._templates('confirm'), threshold=0.85)
                dt = time.time() - t0
                up = float(self.db.get_config('auto_gpu_threshold_up', '0.030'))
                dn = float(self.db.get_config('auto_gpu_threshold_down', '0.020'))
                if dt > up:
                    m = self.rec_gpu.match(frame, self._templates('confirm'), threshold=0.85)
                elif dt < dn:
                    m = m
            else:
                m = rec.match(frame, self._templates('confirm'), threshold=0.85)
            if m:
                x, y, w, h = m['rect']
                tx = x + w//2
                ty = y + h//2
                self.clicker.move_and_click(tx, ty)
                if self.on_log: self.on_log(f"click at {tx},{ty} score={m['score']:.2f}")
            time.sleep(self.interval)

    def _templates(self, category):
        rows = self.db.get_templates(category)
        out = []
        for r in rows:
            item = { 'id': r[0], 'name': r[1], 'category': r[2], 'file_path': r[3], 'match_threshold': r[4], 'roi_x': r[5], 'roi_y': r[6], 'roi_w': r[7], 'roi_h': r[8] }
            if len(r) >= 12:
                item['mask_path'] = r[9]
                item['selection_type'] = r[10]
                item['points_json'] = r[11]
            out.append(item)
        return out
