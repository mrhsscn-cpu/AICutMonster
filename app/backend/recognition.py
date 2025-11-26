import cv2
import numpy as np

class Recognizer:
    def __init__(self, use_gpu=False):
        self.use_gpu = use_gpu and hasattr(cv2, 'cuda')

    def _prep(self, img):
        bgr = img
        lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
        l, a, b = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8,8))
        l = clahe.apply(l)
        lab = cv2.merge([l, a, b])
        enhanced = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)
        blur = cv2.GaussianBlur(enhanced, (0,0), 1.0)
        sharp = cv2.addWeighted(enhanced, 1.5, blur, -0.5, 0)
        denoised = cv2.fastNlMeansDenoisingColored(sharp, None, 3, 3, 7, 21)
        gray = cv2.cvtColor(denoised, cv2.COLOR_BGR2GRAY)
        return gray

    def match(self, image_bgr, templates, threshold=0.8):
        img = self._prep(image_bgr)
        best = None
        for tpl in templates:
            t = cv2.imread(tpl['file_path'], cv2.IMREAD_GRAYSCALE)
            if t is None: continue
            t = cv2.GaussianBlur(t, (3,3), 0)
            mask_path = tpl.get('mask_path')
            use_mask = mask_path and len(mask_path) > 0
            method = cv2.TM_CCORR_NORMED if use_mask else cv2.TM_CCOEFF_NORMED
            if use_mask:
                mask = cv2.imread(mask_path, cv2.IMREAD_GRAYSCALE)
                if mask is None:
                    use_mask = False
                    method = cv2.TM_CCOEFF_NORMED
            if self.use_gpu and not use_mask:
                d_img = cv2.cuda_GpuMat(); d_tpl = cv2.cuda_GpuMat()
                d_img.upload(img); d_tpl.upload(t)
                res = cv2.cuda.matchTemplate(d_img, d_tpl, method)
                res_host = res.download()
            else:
                if use_mask:
                    res_host = cv2.matchTemplate(img, t, method, mask=mask)
                else:
                    res_host = cv2.matchTemplate(img, t, method)
            min_val, max_val, min_loc, max_loc = cv2.minMaxLoc(res_host)
            if max_val >= threshold:
                x, y = max_loc
                h, w = t.shape
                cur = { 'rect': (x, y, w, h), 'score': float(max_val), 'tpl': tpl }
                if not best or cur['score'] > best['score']:
                    best = cur
        return best
