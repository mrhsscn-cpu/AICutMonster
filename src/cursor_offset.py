import win32api
import cv2
import numpy as np
import time

class CursorOffset:
    def __init__(self, recognizer, templates, drift_threshold=12, recalc_interval=3.0):
        self.recognizer = recognizer
        self.templates = templates
        self.offset = (0, 0)
        self.last_ts = 0.0
        self.drift_threshold = drift_threshold
        self.recalc_interval = recalc_interval

    def calibrate(self, image_bgr):
        now = time.time()
        need = (now - self.last_ts) > self.recalc_interval
        if not need and self.offset != (0, 0):
            return self.offset
        res = self.recognizer.match(image_bgr, self.templates, threshold=0.6)
        if not res:
            return self.offset
        rx, ry, rw, rh = res["rect"]
        sword_tip = (rx + int(rw * 0.9), ry + int(rh * 0.1))
        sys_pos = win32api.GetCursorPos()
        ox = sword_tip[0] - sys_pos[0]
        oy = sword_tip[1] - sys_pos[1]
        if self.offset == (0, 0) or abs(ox - self.offset[0]) > self.drift_threshold or abs(oy - self.offset[1]) > self.drift_threshold:
            self.offset = (ox, oy)
            self.last_ts = now
        return self.offset

