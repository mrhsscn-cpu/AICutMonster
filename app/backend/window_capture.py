import win32gui, win32ui, win32con
import win32api
import time
import ctypes
from ctypes import wintypes
user32 = ctypes.windll.user32
import win32process
import numpy as np
import cv2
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

def _capture_printwindow_basic(hwnd):
    rect = win32gui.GetWindowRect(hwnd)
    width = rect[2] - rect[0]
    height = rect[3] - rect[1]
    hwndDC = win32gui.GetWindowDC(hwnd)
    mfcDC = win32ui.CreateDCFromHandle(hwndDC)
    saveDC = mfcDC.CreateCompatibleDC()
    saveBitMap = win32ui.CreateBitmap()
    saveBitMap.CreateCompatibleBitmap(mfcDC, width, height)
    saveDC.SelectObject(saveBitMap)
    user32.PrintWindow(hwnd, saveDC.GetHandleOutput(), 0)
    signedIntsArray = saveBitMap.GetBitmapBits(True)
    img = np.frombuffer(signedIntsArray, dtype=np.uint8)
    img.shape = (height, width, 4)
    bgr = img[:, :, :3]
    win32gui.DeleteObject(saveBitMap.GetHandle())
    saveDC.DeleteDC()
    mfcDC.DeleteDC()
    win32gui.ReleaseDC(hwnd, hwndDC)
    return bgr

def _capture_wm_print(hwnd):
    rect = win32gui.GetWindowRect(hwnd)
    width = rect[2] - rect[0]
    height = rect[3] - rect[1]
    hwndDC = win32gui.GetWindowDC(hwnd)
    mfcDC = win32ui.CreateDCFromHandle(hwndDC)
    saveDC = mfcDC.CreateCompatibleDC()
    saveBitMap = win32ui.CreateBitmap()
    saveBitMap.CreateCompatibleBitmap(mfcDC, width, height)
    saveDC.SelectObject(saveBitMap)
    PRF_CLIENT = 0x00000004
    PRF_CHILDREN = 0x00000010
    PRF_OWNED = 0x00000020
    try:
        win32gui.SendMessage(hwnd, win32con.WM_PRINT, saveDC.GetHandleOutput(), PRF_CLIENT | PRF_CHILDREN | PRF_OWNED)
    except Exception:
        pass
    signedIntsArray = saveBitMap.GetBitmapBits(True)
    img = np.frombuffer(signedIntsArray, dtype=np.uint8)
    img.shape = (height, width, 4)
    bgr = img[:, :, :3]
    win32gui.DeleteObject(saveBitMap.GetHandle())
    saveDC.DeleteDC()
    mfcDC.DeleteDC()
    win32gui.ReleaseDC(hwnd, hwndDC)
    return bgr

def _is_image_valid(bgr):
    try:
        if bgr is None:
            return False
        if bgr.size == 0:
            return False
        if bgr.ndim != 3 or bgr.shape[2] != 3:
            return False
        if np.count_nonzero(bgr) == 0:
            return False
        return True
    except Exception:
        return False

def has_native_capture_support(identifier):
    try:
        if isinstance(identifier, int) or (isinstance(identifier, str) and identifier.isdigit()):
            hwnd = int(identifier)
        else:
            hwnd = win32gui.FindWindow(None, identifier)
        if not hwnd:
            return False
        img = None
        try:
            img = _capture_printwindow(hwnd)
        except Exception:
            img = None
        return _is_image_valid(img)
    except Exception:
        return False

def _get_window_info(hwnd):
    try:
        title = win32gui.GetWindowText(hwnd)
        rect = win32gui.GetWindowRect(hwnd)
        client = win32gui.GetClientRect(hwnd)
        ex_style = win32api.GetWindowLong(hwnd, win32con.GWL_EXSTYLE)
        style = win32api.GetWindowLong(hwnd, win32con.GWL_STYLE)
        is_min = win32gui.IsIconic(hwnd) != 0
        is_max = win32gui.IsZoomed(hwnd) != 0
        is_layered = (ex_style & win32con.WS_EX_LAYERED) != 0
        is_cloaked = _is_window_cloaked(hwnd)
        hmon = win32api.MonitorFromWindow(hwnd, win32con.MONITOR_DEFAULTTONEAREST)
        mi = win32api.GetMonitorInfo(hmon)
        return {
            'hwnd': hwnd,
            'title': title,
            'style': int(style),
            'ex_style': int(ex_style),
            'is_minimized': bool(is_min),
            'is_maximized': bool(is_max),
            'is_layered': bool(is_layered),
            'is_cloaked': bool(is_cloaked),
            'rect': {'x': rect[0], 'y': rect[1], 'w': rect[2]-rect[0], 'h': rect[3]-rect[1]},
            'client': {'w': client[2]-client[0], 'h': client[3]-client[1]},
            'monitor': {'name': mi.get('Device', ''), 'rect': mi.get('Monitor')}
        }
    except Exception as e:
        return {'hwnd': hwnd, 'error': str(e)}

def capture_any_detailed(identifier, roi=None, allow_crop_black=True):
    if isinstance(identifier, int) or (isinstance(identifier, str) and identifier.isdigit()):
        hwnd = int(identifier)
    else:
        hwnd = win32gui.FindWindow(None, identifier)
    if not hwnd:
        return {'image': None, 'error': 'window not found', 'method': None, 'elapsed_ms': 0.0, 'window': None}
    info = _get_window_info(hwnd)
    methods = []
    if info.get('is_layered'):
        methods = ['printwindow_full', 'wm_print', 'bitblt']
    else:
        methods = ['printwindow_full', 'printwindow', 'bitblt']
    if info.get('is_minimized'):
        methods = ['printwindow_full', 'wm_print', 'printwindow']
    start = time.time()
    last_err = None
    img = None
    used = None
    for m in methods:
        try:
            if m == 'printwindow_full':
                img = _capture_printwindow(hwnd)
            elif m == 'printwindow':
                img = _capture_printwindow_basic(hwnd)
            elif m == 'wm_print':
                img = _capture_wm_print(hwnd)
            elif m == 'bitblt':
                img = _capture_bitblt(hwnd)
            used = m
            if _is_image_valid(img):
                break
        except Exception as e:
            last_err = str(e)
            img = None
            used = m
    elapsed = (time.time() - start) * 1000.0
    if img is None or not _is_image_valid(img):
        return {'image': None, 'error': last_err or 'capture failed', 'method': used, 'elapsed_ms': elapsed, 'window': info}
    bgr = img
    if allow_crop_black:
        try:
            gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
            _, thresh = cv2.threshold(gray, 1, 255, cv2.THRESH_BINARY)
            nz = cv2.findNonZero(thresh)
            if nz is not None:
                x, y, w, h = cv2.boundingRect(nz)
                if w > 0 and h > 0 and (w < bgr.shape[1] or h < bgr.shape[0]):
                    bgr = bgr[y:y+h, x:x+w]
        except Exception:
            pass
    if roi:
        x, y, w, h = roi
        x = max(0, x); y = max(0, y)
        w = max(1, w); h = max(1, h)
        bgr = bgr[y:y+h, x:x+w]
    return {'image': bgr, 'error': None, 'method': used, 'elapsed_ms': elapsed, 'window': info}

def capture_any(identifier, roi=None):
    res = capture_any_detailed(identifier, roi=roi)
    if res['image'] is None:
        raise RuntimeError(res.get('error') or 'capture failed')
    return res['image']

def capture(title, roi=None):
    return capture_any(title, roi)
