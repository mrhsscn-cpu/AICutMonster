import sqlite3

class Database:
    def __init__(self, path):
        self.path = path
        self.conn = sqlite3.connect(self.path, check_same_thread=False)

    def init_schema(self):
        cur = self.conn.cursor()
        cur.execute("""CREATE TABLE IF NOT EXISTS templates(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            category TEXT,
            file_path TEXT,
            match_threshold REAL,
            roi_x INTEGER, roi_y INTEGER, roi_w INTEGER, roi_h INTEGER,
            created_at INTEGER
        )""")
        try:
            cur.execute("ALTER TABLE templates ADD COLUMN mask_path TEXT")
        except Exception:
            pass
        try:
            cur.execute("ALTER TABLE templates ADD COLUMN selection_type TEXT")
        except Exception:
            pass
        try:
            cur.execute("ALTER TABLE templates ADD COLUMN points_json TEXT")
        except Exception:
            pass
        cur.execute("""CREATE TABLE IF NOT EXISTS config(
            key TEXT PRIMARY KEY,
            value TEXT
        )""")
        cur.execute("""CREATE TABLE IF NOT EXISTS logs(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ts INTEGER,
            type TEXT,
            message TEXT
        )""")
        self.conn.commit()

    def insert_template(self, name, category, file_path, thr, rx, ry, rw, rh):
        cur = self.conn.cursor()
        cur.execute("INSERT INTO templates(name,category,file_path,match_threshold,roi_x,roi_y,roi_w,roi_h,created_at) VALUES(?,?,?,?,?,?,?,?, strftime('%s','now'))",
                    (name, category, file_path, thr, rx, ry, rw, rh))
        self.conn.commit()

    def insert_template_ext(self, name, category, file_path, thr, rx, ry, rw, rh, mask_path=None, selection_type=None, points_json=None):
        cur = self.conn.cursor()
        cur.execute("INSERT INTO templates(name,category,file_path,match_threshold,roi_x,roi_y,roi_w,roi_h,created_at,mask_path,selection_type,points_json) VALUES(?,?,?,?,?,?,?,?, strftime('%s','now'),?,?,?)",
                    (name, category, file_path, thr, rx, ry, rw, rh, mask_path, selection_type, points_json))
        self.conn.commit()

    def delete_template(self, tpl_id):
        cur = self.conn.cursor()
        cur.execute("DELETE FROM templates WHERE id=?", (tpl_id,))
        self.conn.commit()

    def get_template_by_id(self, tpl_id):
        cur = self.conn.cursor()
        cur.execute("SELECT id,name,category,file_path,match_threshold,roi_x,roi_y,roi_w,roi_h,mask_path,selection_type,points_json FROM templates WHERE id=?", (tpl_id,))
        return cur.fetchone()

    def get_templates(self, category):
        cur = self.conn.cursor()
        cur.execute("SELECT id,name,category,file_path,match_threshold,roi_x,roi_y,roi_w,roi_h,mask_path,selection_type,points_json FROM templates WHERE category=? ORDER BY id DESC", (category,))
        return cur.fetchall()

    def set_config(self, key, value):
        cur = self.conn.cursor()
        cur.execute("REPLACE INTO config(key,value) VALUES(?,?)", (key, str(value)))
        self.conn.commit()

    def get_config(self, key, default=None):
        try:
            if key is None:
                return default
            cur = self.conn.cursor()
            cur.execute("SELECT value FROM config WHERE key=?", (str(key),))
            row = cur.fetchone()
            return row[0] if row else default
        except Exception:
            return default

    def get_all_configs(self):
        cur = self.conn.cursor()
        cur.execute("SELECT key, value FROM config")
        rows = cur.fetchall()
        return { r[0]: r[1] for r in rows }

    def log(self, t, msg):
        cur = self.conn.cursor()
        cur.execute("INSERT INTO logs(ts,type,message) VALUES(strftime('%s','now'), ?, ?)", (t, msg))
        self.conn.commit()

    def get_logs_since(self, since_id, limit):
        cur = self.conn.cursor()
        cur.execute("SELECT id, ts, type, message FROM logs WHERE id>? ORDER BY id ASC LIMIT ?", (since_id, limit))
        rows = cur.fetchall()
        return [{ 'id': r[0], 'ts': r[1], 'type': r[2], 'message': r[3] } for r in rows]
