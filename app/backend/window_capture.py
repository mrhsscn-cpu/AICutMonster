import win32gui, win32ui, win32con
import ctypes
from ctypes import wintypes
user32 = ctypes.windll.user32
import win32process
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
    # ensure foreground window present even if filtered out
    try:
        fg = win32gui.GetForegroundWindow()
        if fg:
            title = win32gui.GetWindowText(fg)
            if title and (fg, title) not in out:
                out.insert(0, (fg, title))
    except Exception:
        pass
    return out

def get_active_window():
    try:
        hwnd = win32gui.GetForegroundWindow()
        if not hwnd:
            return None
        title = win32gui.GetWindowText(hwnd)
        if not title:
            return None
        tid, pid = win32process.GetWindowThreadProcessId(hwnd)
        return {'hwnd': hwnd, 'title': title, 'pid': pid}
    except Exception:
        return None

def _capture_bitblt(hwnd):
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
    return bgr

def _capture_printwindow(hwnd):
    rect = win32gui.GetWindowRect(hwnd)
    width = rect[2] - rect[0]
    height = rect[3] - rect[1]
    hwndDC = win32gui.GetWindowDC(hwnd)
    mfcDC = win32ui.CreateDCFromHandle(hwndDC)
    saveDC = mfcDC.CreateCompatibleDC()
    saveBitMap = win32ui.CreateBitmap()
    saveBitMap.CreateCompatibleBitmap(mfcDC, width, height)
    saveDC.SelectObject(saveBitMap)
    PW_RENDERFULLCONTENT = 0x00000002
    user32.PrintWindow(hwnd, saveDC.GetHandleOutput(), PW_RENDERFULLCONTENT)
    signedIntsArray = saveBitMap.GetBitmapBits(True)
    img = np.frombuffer(signedIntsArray, dtype=np.uint8)
    img.shape = (height, width, 4)
    bgr = img[:, :, :3]
    win32gui.DeleteObject(saveBitMap.GetHandle())
    saveDC.DeleteDC()
    mfcDC.DeleteDC()
    win32gui.ReleaseDC(hwnd, hwndDC)
    return bgr

def capture_any(identifier, roi=None):
    if isinstance(identifier, int) or (isinstance(identifier, str) and identifier.isdigit()):
        hwnd = int(identifier)
    else:
        hwnd = win32gui.FindWindow(None, identifier)
    if not hwnd:
        raise RuntimeError('window not found')
    img = None
    try:
        img = _capture_printwindow(hwnd)
    except Exception:
        pass
    if img is None or img.size == 0:
        img = _capture_bitblt(hwnd)
    bgr = img
    if roi:
        x, y, w, h = roi
        x = max(0, x); y = max(0, y)
        w = max(1, w); h = max(1, h)
        bgr = bgr[y:y+h, x:x+w]
    return bgr

def capture(title, roi=None):
    return capture_any(title, roi)
