import threading
import tkinter as tk
import tkinter.ttk as ttk
import time
import traceback
import os
import sys
from PIL import Image, ImageTk
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

class App:
    def __init__(self, root):
        self.root = root
        self.root.title("自动封妖")
        self.root.geometry("840x600")
        self.status_var = tk.StringVar(value="未启动")
        self.window_titles = []
        self.selected_title = tk.StringVar()
        self.scheduler_thread = None
        self.running = False
        self.preview_enabled = False
        self.preview_img = None
        self.gpu_global = tk.BooleanVar(value=False)
        self.gpu_templates = tk.BooleanVar(value=False)
        self.gpu_cursor = tk.BooleanVar(value=False)
        self.gpu_auto = tk.BooleanVar(value=False)
        self.auto_up = tk.IntVar(value=25)
        self.auto_down = tk.IntVar(value=15)
        self.interval_ms = tk.IntVar(value=20)
        self._build()
        self._refresh_windows()

    def _build(self):
        nb = ttk.Notebook(self.root)
        nb.pack(fill=tk.BOTH, expand=True)

        tab_ctrl = ttk.Frame(nb)
        tab_prev = ttk.Frame(nb)
        tab_logs = ttk.Frame(nb)
        tab_tpl = ttk.Frame(nb)
        nb.add(tab_ctrl, text="控制台")
        nb.add(tab_prev, text="实时预览")
        nb.add(tab_tpl, text="模板管理")
        nb.add(tab_logs, text="运行日志")

        frm = tab_ctrl
        ttk.Label(frm, text="选择窗口").grid(row=0, column=0, sticky=tk.W)
        self.cmb = ttk.Combobox(frm, textvariable=self.selected_title, values=self.window_titles, state="readonly")
        self.cmb.grid(row=0, column=1, sticky=tk.EW)
        frm.columnconfigure(1, weight=1)
        ttk.Button(frm, text="刷新窗口", command=self._refresh_windows).grid(row=0, column=2, padx=6)
        ttk.Label(frm, text="状态").grid(row=1, column=0, sticky=tk.W, pady=(8,0))
        ttk.Label(frm, textvariable=self.status_var).grid(row=1, column=1, sticky=tk.W, pady=(8,0))
        ttk.Label(frm, text="调度周期(ms)").grid(row=2, column=0, sticky=tk.W, pady=(8,0))
        ttk.Spinbox(frm, from_=5, to=100, textvariable=self.interval_ms, width=6).grid(row=2, column=1, sticky=tk.W, pady=(8,0))
        gpu_box = ttk.LabelFrame(frm, text="GPU")
        gpu_box.grid(row=3, column=0, columnspan=3, sticky=tk.EW, pady=10)
        ttk.Checkbutton(gpu_box, text="全局", variable=self.gpu_global, command=self._apply_gpu_cfg).grid(row=0, column=0, sticky=tk.W, padx=6, pady=4)
        ttk.Checkbutton(gpu_box, text="模板", variable=self.gpu_templates, command=self._apply_gpu_cfg).grid(row=0, column=1, sticky=tk.W, padx=6, pady=4)
        ttk.Checkbutton(gpu_box, text="鼠标", variable=self.gpu_cursor, command=self._apply_gpu_cfg).grid(row=0, column=2, sticky=tk.W, padx=6, pady=4)
        ttk.Checkbutton(gpu_box, text="自动模式", variable=self.gpu_auto, command=self._apply_gpu_cfg).grid(row=0, column=3, sticky=tk.W, padx=6, pady=4)
        ttk.Label(gpu_box, text="上阈值ms").grid(row=1, column=0, sticky=tk.W, padx=6)
        ttk.Spinbox(gpu_box, from_=5, to=100, textvariable=self.auto_up, width=6, command=self._apply_gpu_cfg).grid(row=1, column=1, sticky=tk.W)
        ttk.Label(gpu_box, text="下阈值ms").grid(row=1, column=2, sticky=tk.W)
        ttk.Spinbox(gpu_box, from_=5, to=100, textvariable=self.auto_down, width=6, command=self._apply_gpu_cfg).grid(row=1, column=3, sticky=tk.W)
        self.btn_start = ttk.Button(frm, text="启动", command=self._start)
        self.btn_start.grid(row=4, column=0, pady=12)
        self.btn_stop = ttk.Button(frm, text="停止", command=self._stop, state=tk.DISABLED)
        self.btn_stop.grid(row=4, column=1, pady=12, sticky=tk.W)

        pv = tab_prev
        self.prev_label = ttk.Label(pv)
        self.prev_label.pack(fill=tk.BOTH, expand=True, padx=8, pady=8)
        ttk.Button(pv, text="开启/关闭预览", command=self._toggle_preview).pack(pady=6)

        tp = tab_tpl
        self.tpl_tree = ttk.Treeview(tp, columns=("id","name","cat","thr"), show="headings")
        self.tpl_tree.heading("id", text="ID")
        self.tpl_tree.heading("name", text="名称")
        self.tpl_tree.heading("cat", text="分类")
        self.tpl_tree.heading("thr", text="阈值")
        self.tpl_tree.pack(fill=tk.BOTH, expand=True, padx=8, pady=8)
        ttk.Button(tp, text="刷新模板", command=self._load_templates).pack(side=tk.LEFT, padx=8, pady=6)

        lg = tab_logs
        self.log = tk.Text(lg, height=24)
        self.log.pack(fill=tk.BOTH, expand=True, padx=8, pady=8)

    def _refresh_windows(self):
        try:
            from src.window_capture import list_windows
            self.window_titles = list_windows()
            self.cmb["values"] = self.window_titles
            if self.window_titles and not self.selected_title.get():
                self.selected_title.set(self.window_titles[0])
            self._log("已刷新窗口列表")
        except Exception as e:
            self._log(str(e))
            self._log(traceback.format_exc())

    def _start(self):
        if self.running:
            return
        title = self.selected_title.get()
        if not title:
            self._log("未选择窗口")
            return
        self._apply_gpu_cfg()
        self.running = True
        self.btn_start["state"] = tk.DISABLED
        self.btn_stop["state"] = tk.NORMAL
        self.status_var.set("运行中")
        self.scheduler_thread = threading.Thread(target=self._run_scheduler, args=(title,), daemon=True)
        self.scheduler_thread.start()
        threading.Thread(target=self._run_preview, args=(title,), daemon=True).start()

    def _stop(self):
        self.running = False
        self.btn_start["state"] = tk.NORMAL
        self.btn_stop["state"] = tk.DISABLED
        self.status_var.set("未启动")
        self._log("已停止")

    def _run_scheduler(self, title):
        try:
            from src.scheduler import Scheduler
            from src.db import Database
            db = Database("app.db")
            db.init_schema()
            scheduler = Scheduler(db=db, window_title=title, on_log=self._log, interval_ms=int(self.interval_ms.get()))
            scheduler.start()
            while self.running:
                time.sleep(0.05)
            scheduler.stop()
        except Exception as e:
            self._log(str(e))
            self._log(traceback.format_exc())

    def _log(self, msg):
        ts = time.strftime("%H:%M:%S")
        self.log.insert(tk.END, f"[{ts}] {msg}\n")
        self.log.see(tk.END)

    def _apply_gpu_cfg(self):
        try:
            from src.db import Database
            db = Database("app.db")
            db.init_schema()
            db.set_config("use_gpu_global", "1" if self.gpu_global.get() else "0")
            db.set_config("use_gpu_templates", "1" if self.gpu_templates.get() else "0")
            db.set_config("use_gpu_cursor", "1" if self.gpu_cursor.get() else "0")
            db.set_config("use_gpu_auto", "1" if self.gpu_auto.get() else "0")
            db.set_config("auto_gpu_threshold_up", str(self.auto_up.get()))
            db.set_config("auto_gpu_threshold_down", str(self.auto_down.get()))
        except Exception as e:
            self._log(str(e))

    def _toggle_preview(self):
        self.preview_enabled = not self.preview_enabled

    def _run_preview(self, title):
        try:
            from src.window_capture import capture
            while self.running:
                if self.preview_enabled:
                    img = capture(title, roi=None)
                    im = Image.fromarray(img[:, :, ::-1])
                    im = im.resize((min(800, im.width), int(im.height * min(800, im.width) / im.width)))
                    self.preview_img = ImageTk.PhotoImage(im)
                    self.prev_label.configure(image=self.preview_img)
                time.sleep(0.05)
        except Exception as e:
            self._log(str(e))

    def _load_templates(self):
        try:
            from src.db import Database
            db = Database("app.db")
            rows1 = db.get_templates("confirm")
            rows2 = db.get_templates("cursor")
            self.tpl_tree.delete(*self.tpl_tree.get_children())
            for row in rows1 + rows2:
                self.tpl_tree.insert("", tk.END, values=(row[0], row[1], row[2], row[4]))
            self._log("模板列表已刷新")
        except Exception as e:
            self._log(str(e))


def main():
    root = tk.Tk()
    App(root)
    root.mainloop()


if __name__ == "__main__":
    main()

