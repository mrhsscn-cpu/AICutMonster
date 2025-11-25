import sqlite3

class Database:
    def __init__(self, path):
        self.path = path

    def _connect(self):
        return sqlite3.connect(self.path)

    def init_schema(self):
        con = self._connect()
        cur = con.cursor()
        cur.execute("CREATE TABLE IF NOT EXISTS templates (id INTEGER PRIMARY KEY, name TEXT, category TEXT, file_path TEXT, match_threshold REAL, roi_x INT, roi_y INT, roi_w INT, roi_h INT, enabled INT DEFAULT 1)")
        cur.execute("CREATE TABLE IF NOT EXISTS system_config (key TEXT PRIMARY KEY, value TEXT)")
        cur.execute("CREATE TABLE IF NOT EXISTS logs (id INTEGER PRIMARY KEY AUTOINCREMENT, ts DATETIME DEFAULT CURRENT_TIMESTAMP, level TEXT, message TEXT)")
        con.commit()
        con.close()

    def get_templates(self, category):
        con = self._connect()
        cur = con.cursor()
        cur.execute("SELECT id, name, category, file_path, match_threshold, roi_x, roi_y, roi_w, roi_h FROM templates WHERE enabled=1 AND category=?", (category,))
        rows = cur.fetchall()
        con.close()
        return rows

    def insert_template(self, name, category, file_path, match_threshold, rx, ry, rw, rh):
        con = self._connect()
        cur = con.cursor()
        cur.execute(
            "INSERT INTO templates(name, category, file_path, match_threshold, roi_x, roi_y, roi_w, roi_h, enabled) VALUES(?,?,?,?,?,?,?,?,1)",
            (name, category, file_path, match_threshold, rx, ry, rw, rh)
        )
        con.commit()
        con.close()

    def delete_template(self, tpl_id):
        con = self._connect()
        cur = con.cursor()
        cur.execute("DELETE FROM templates WHERE id=?", (tpl_id,))
        con.commit()
        con.close()

    def get_template_by_id(self, tpl_id):
        con = self._connect()
        cur = con.cursor()
        cur.execute("SELECT id, name, category, file_path FROM templates WHERE id=?", (tpl_id,))
        row = cur.fetchone()
        con.close()
        return row

    def get_config(self, key, default=None):
        con = self._connect()
        cur = con.cursor()
        cur.execute("SELECT value FROM system_config WHERE key=?", (key,))
        row = cur.fetchone()
        con.close()
        if not row:
            return default
        return row[0]

    def set_config(self, key, value):
        con = self._connect()
        cur = con.cursor()
        cur.execute("INSERT INTO system_config(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, value))
        con.commit()
        con.close()

    def log(self, level, message):
        con = self._connect()
        cur = con.cursor()
        cur.execute("INSERT INTO logs(level, message) VALUES(?, ?)", (level, message))
        con.commit()
        con.close()

    def get_logs_since(self, since_id=0, limit=200):
        con = self._connect()
        cur = con.cursor()
        cur.execute("SELECT id, ts, level, message FROM logs WHERE id>? ORDER BY id ASC LIMIT ?", (since_id, limit))
        rows = cur.fetchall()
        con.close()
        out = []
        for i, ts, level, message in rows:
            out.append({'id': i, 'timestamp': ts, 'type': level, 'message': message})
        return out

