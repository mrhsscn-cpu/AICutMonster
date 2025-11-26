import unittest
import platform
from app.backend.window_capture import capture_any_detailed, list_windows

class TestWindowCaptureDetailed(unittest.TestCase):
    def test_invalid_title_returns_error(self):
        res = capture_any_detailed('___nonexistent___')
        self.assertIsNone(res['image'])
        self.assertIsNotNone(res['error'])

    def test_capture_some_window_or_skip(self):
        if platform.system() != 'Windows':
            self.skipTest('Windows only')
        wins = list_windows()
        if not wins:
            self.skipTest('no windows')
        hwnd, _ = wins[0]
        res = capture_any_detailed(hwnd)
        if res['image'] is None:
            # even if fails, method and error should be present
            self.assertIsNotNone(res['method'])
            self.assertIsNotNone(res['error'])
        else:
            self.assertGreater(res['image'].size, 0)

if __name__ == '__main__':
    unittest.main()
