import random
import time
import math
import win32api
import win32con

def bezier(p0, p1, p2, steps):
    pts = []
    for i in range(steps + 1):
        t = i / steps
        x = (1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0]
        y = (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]
        pts.append((int(x), int(y)))
    return pts

class HumanClicker:
    def __init__(self, jitter_min=3, jitter_max=10, speed_min=1, speed_max=3, press_min_ms=30, press_max_ms=120):
        self.jitter_min = jitter_min
        self.jitter_max = jitter_max
        self.speed_min = speed_min
        self.speed_max = speed_max
        self.press_min_ms = press_min_ms
        self.press_max_ms = press_max_ms

    def move_and_click(self, target_x, target_y):
        cur = win32api.GetCursorPos()
        jx = random.randint(self.jitter_min, self.jitter_max) * random.choice([-1, 1])
        jy = random.randint(self.jitter_min, self.jitter_max) * random.choice([-1, 1])
        tx = target_x + jx
        ty = target_y + jy
        mid_dx = random.randint(20, 140) * random.choice([-1, 1])
        mid_dy = random.randint(20, 140) * random.choice([-1, 1])
        p0 = cur
        p1 = (cur[0] + mid_dx, cur[1] + mid_dy)
        p2 = (tx, ty)
        steps = max(12, int(math.hypot(tx - cur[0], ty - cur[1]) / 8))
        pts = bezier(p0, p1, p2, steps)
        delay_ms = random.randint(self.speed_min, self.speed_max)
        for px, py in pts:
            win32api.SetCursorPos((px, py))
            time.sleep(delay_ms / 1000.0)
        win32api.mouse_event(win32con.MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
        time.sleep(random.randint(self.press_min_ms, self.press_max_ms) / 1000.0)
        win32api.mouse_event(win32con.MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)

