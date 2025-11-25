import cv2
import numpy as np
import os

class Recognizer:
    def __init__(self, use_gpu=False):
        self.use_gpu = use_gpu and hasattr(cv2, "cuda")
        self.cache = {}

    def _load_template(self, path):
        key = (path, "gray")
        if key in self.cache:
            return self.cache[key]
        if not os.path.exists(path):
            return None
        img = cv2.imread(path, cv2.IMREAD_GRAYSCALE)
        if img is None:
            return None
        img = cv2.GaussianBlur(img, (3, 3), 0)
        self.cache[key] = img
        return img

    def match(self, image_bgr, templates, roi=None, threshold=0.8, strategy="max"):
        if image_bgr is None or len(templates) == 0:
            return None
        img = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
        img = cv2.GaussianBlur(img, (3, 3), 0)
        if roi:
            rx, ry, rw, rh = roi
            img_roi = img[ry:ry+rh, rx:rx+rw]
        else:
            img_roi = img
        best = None
        for tpath in templates:
            tpl = self._load_template(tpath)
            if tpl is None:
                continue
            if self.use_gpu:
                gpu_img = cv2.cuda_GpuMat()
                gpu_tpl = cv2.cuda_GpuMat()
                gpu_img.upload(img_roi)
                gpu_tpl.upload(tpl)
                res = cv2.cuda.matchTemplate(gpu_img, gpu_tpl, cv2.TM_CCOEFF_NORMED)
                res_mat = res.download()
            else:
                res_mat = cv2.matchTemplate(img_roi, tpl, cv2.TM_CCOEFF_NORMED)
            min_val, max_val, min_loc, max_loc = cv2.minMaxLoc(res_mat)
            if max_val >= threshold:
                if roi:
                    abs_x = rx + max_loc[0]
                    abs_y = ry + max_loc[1]
                else:
                    abs_x = max_loc[0]
                    abs_y = max_loc[1]
                rect = (abs_x, abs_y, tpl.shape[1], tpl.shape[0])
                item = {"score": max_val, "rect": rect, "template": tpath}
                if best is None:
                    best = item
                else:
                    if strategy == "max" and item["score"] > best["score"]:
                        best = item
        return best

