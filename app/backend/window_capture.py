import win32gui, win32ui, win32con
import numpy as np
import ctypes
from ctypes import wintypes

def _is_window_cloaked(hwnd):
    try:
        DWMWA_CLOAKED = 14
        val = wintypes.DWORD()
        res = ctypes.windll.dwmapi.DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, ctypes.byref(val), ctypes.sizeof(val))
        return res == 0 and val.value != 0
    except Exception:
        return False

def list_windows():
    out = []
    def enum_handler(hwnd, _):
        if not win32gui.IsWindowVisible(hwnd):
            return
        if _is_window_cloaked(hwnd):
            return
        length = win32gui.GetWindowTextLength(hwnd)
        if length == 0:
            return
        title = win32gui.GetWindowText(hwnd)
        if not title or not title.strip():
            return
        out.append((hwnd, title))
    win32gui.EnumWindows(enum_handler, None)
    return out

def capture(title, roi=None):
    hwnd = win32gui.FindWindow(None, title)
    if not hwnd:
        raise RuntimeError('window not found')
    left, top, right, bottom = win32gui.GetClientRect(hwnd)
    width = right - left
    height = bottom - top
    hwndDC = win32gui.GetWindowDC(hwnd)
    mfcDC = win32ui.CreateDCFromHandle(hwndDC)
    saveDC = mfcDC.CreateCompatibleDC()
    saveBitMap = win32ui.CreateBitmap()
    saveBitMap.CreateCompatibleBitmap(mfcDC, width, height)
    saveDC.SelectObject(saveBitMap)
    saveDC.BitBlt((0, 0), (width, height), mfcDC, (0, 0), win32con.SRCCOPY)
    signedIntsArray = saveBitMap.GetBitmapBits(True)
    img = np.frombuffer(signedIntsArray, dtype=np.uint8)
    img.shape = (height, width, 4)
    bgr = img[:, :, :3]
    win32gui.DeleteObject(saveBitMap.GetHandle())
    saveDC.DeleteDC()
    mfcDC.DeleteDC()
    win32gui.ReleaseDC(hwnd, hwndDC)
    if roi:
        x, y, w, h = roi
        x = max(0, x); y = max(0, y)
        w = max(1, w); h = max(1, h)
        bgr = bgr[y:y+h, x:x+w]
    return bgr
