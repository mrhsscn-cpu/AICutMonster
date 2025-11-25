import win32gui
import win32ui
import win32con
import win32api
import numpy as np

def list_windows():
    titles = []
    def _enum(hwnd, _):
        if win32gui.IsWindowVisible(hwnd):
            t = win32gui.GetWindowText(hwnd)
            if t:
                titles.append(t)
    win32gui.EnumWindows(_enum, None)
    return titles

def get_client_rect(hwnd):
    rect = win32gui.GetClientRect(hwnd)
    pt = win32gui.ClientToScreen(hwnd, (0, 0))
    x = pt[0]
    y = pt[1]
    w = rect[2] - rect[0]
    h = rect[3] - rect[1]
    return x, y, w, h

def capture(title, roi=None):
    hwnd = win32gui.FindWindow(None, title)
    if not hwnd:
        raise RuntimeError("窗口未找到")
    x, y, w, h = get_client_rect(hwnd)
    srcdc = win32ui.CreateDCFromHandle(win32gui.GetWindowDC(hwnd))
    memdc = srcdc.CreateCompatibleDC()
    bmp = win32ui.CreateBitmap()
    bmp.CreateCompatibleBitmap(srcdc, w, h)
    memdc.SelectObject(bmp)
    memdc.BitBlt((0, 0), (w, h), srcdc, (x, y), win32con.SRCCOPY)
    buf = bmp.GetBitmapBits(True)
    img = np.frombuffer(buf, dtype=np.uint8)
    img.shape = (h, w, 4)
    img = img[:, :, :3]
    img = img[:, :, ::-1]
    if roi:
        rx, ry, rw, rh = roi
        rx = max(0, rx)
        ry = max(0, ry)
        rw = min(rw, img.shape[1] - rx)
        rh = min(rh, img.shape[0] - ry)
        img = img[ry:ry+rh, rx:rx+rw]
    win32gui.DeleteObject(bmp.GetHandle())
    memdc.DeleteDC()
    srcdc.DeleteDC()
    win32gui.ReleaseDC(hwnd, win32gui.GetWindowDC(hwnd))
    return img

