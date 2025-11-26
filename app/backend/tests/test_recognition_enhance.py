import unittest
import numpy as np
import cv2
from app.backend.recognition import Recognizer

class TestRecognitionEnhance(unittest.TestCase):
    def test_prep_preserves_geometry(self):
        img = np.zeros((120, 200, 3), dtype=np.uint8)
        cv2.rectangle(img, (50, 30), (150, 90), (255,255,255), -1)
        rec = Recognizer(use_gpu=False)
        g = rec._prep(img)
        self.assertEqual(g.shape, (120, 200))

    def test_masked_match(self):
        target = np.zeros((100, 100, 3), dtype=np.uint8)
        cv2.circle(target, (60, 60), 15, (255,255,255), -1)
        tpl = np.zeros((30, 30), dtype=np.uint8)
        cv2.circle(tpl, (15, 15), 15, 255, -1)
        mask = tpl.copy()
        rec = Recognizer(use_gpu=False)
        img = rec._prep(target)
        res = cv2.matchTemplate(img, tpl, cv2.TM_CCORR_NORMED, mask=mask)
        _, max_val, _, max_loc = cv2.minMaxLoc(res)
        self.assertGreater(max_val, 0.5)

if __name__ == '__main__':
    unittest.main()
