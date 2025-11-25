import time

class CursorOffset:
    def __init__(self, recognizer, templates, drift_threshold=12, recalc_interval=3.0):
        self.recognizer = recognizer
        self.templates = templates
        self.drift_threshold = drift_threshold
        self.recalc_interval = recalc_interval
        self.last_recalc = 0
        self.offset = (0,0)

    def calibrate(self, image_bgr):
        now = time.time()
        if now - self.last_recalc < self.recalc_interval:
            return self.offset
        m = self.recognizer.match(image_bgr, self.templates, threshold=0.7)
        if m:
            x, y, w, h = m['rect']
            cx = x + w//2
            cy = y + h//2
            self.offset = (cx, cy)
            self.last_recalc = now
        return self.offset
