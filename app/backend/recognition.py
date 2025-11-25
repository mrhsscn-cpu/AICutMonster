import cv2
import numpy as np

class Recognizer:
    def __init__(self, use_gpu=False):
        self.use_gpu = use_gpu and hasattr(cv2, 'cuda')

    def _prep(self, img):
        g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        g = cv2.GaussianBlur(g, (3,3), 0)
        return g

    def match(self, image_bgr, templates, threshold=0.8):
        img = self._prep(image_bgr)
        best = None
        for tpl in templates:
            t = cv2.imread(tpl['file_path'], cv2.IMREAD_GRAYSCALE)
            if t is None: continue
            t = cv2.GaussianBlur(t, (3,3), 0)
            if self.use_gpu:
                d_img = cv2.cuda_GpuMat(); d_tpl = cv2.cuda_GpuMat()
                d_img.upload(img); d_tpl.upload(t)
                res = cv2.cuda.matchTemplate(d_img, d_tpl, cv2.TM_CCOEFF_NORMED)
                res_host = res.download()
            else:
                res_host = cv2.matchTemplate(img, t, cv2.TM_CCOEFF_NORMED)
            min_val, max_val, min_loc, max_loc = cv2.minMaxLoc(res_host)
            if max_val >= threshold:
                x, y = max_loc
                h, w = t.shape
                cur = { 'rect': (x, y, w, h), 'score': float(max_val), 'tpl': tpl }
                if not best or cur['score'] > best['score']:
                    best = cur
        return best
