import random, time
import win32api, win32con

def bezier(p0, p1, p2, steps):
    pts = []
    for i in range(steps+1):
        t = i/steps
        x = (1-t)*(1-t)*p0[0] + 2*(1-t)*t*p1[0] + t*t*p2[0]
        y = (1-t)*(1-t)*p0[1] + 2*(1-t)*t*p1[1] + t*t*p2[1]
        pts.append((int(x), int(y)))
    return pts

class HumanClicker:
    def move_and_click(self, tx, ty):
        sx, sy = win32api.GetCursorPos()
        mx = (sx + tx)//2 + random.randint(-10, 10)
        my = (sy + ty)//2 + random.randint(-10, 10)
        path = bezier((sx, sy), (mx, my), (tx, ty), steps=30)
        for x, y in path:
            win32api.SetCursorPos((x, y))
            time.sleep(random.uniform(0.005, 0.02))
        win32api.mouse_event(win32con.MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
        time.sleep(random.uniform(0.03, 0.12))
        win32api.mouse_event(win32con.MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)
