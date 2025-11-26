import unittest
import sys
import platform
from app.backend import window_capture as wc

class TestWindowCapture(unittest.TestCase):
    def test_list_windows(self):
        if platform.system() != 'Windows':
            self.skipTest('Windows only')
        wins = wc.list_windows()
        self.assertIsInstance(wins, list)
        self.assertGreater(len(wins), 0)

    def test_active_window(self):
        if platform.system() != 'Windows':
            self.skipTest('Windows only')
        aw = wc.get_active_window()
        self.assertTrue(aw is None or isinstance(aw, dict))

    def test_capture_any(self):
        if platform.system() != 'Windows':
            self.skipTest('Windows only')
        wins = wc.list_windows()
        self.assertGreater(len(wins), 0)
        hwnd, _ = wins[0]
        img = wc.capture_any(hwnd)
        self.assertIsNotNone(img)
        self.assertEqual(len(img.shape), 3)
        self.assertEqual(img.shape[2], 3)
        self.assertGreater(img.size, 0)

    def test_native_support(self):
        if platform.system() != 'Windows':
            self.skipTest('Windows only')
        wins = wc.list_windows()
        hwnd, _ = wins[0]
        ok = wc.has_native_capture_support(hwnd)
        self.assertIn(ok, [True, False])

if __name__ == '__main__':
    unittest.main()
