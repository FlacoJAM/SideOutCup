"""Servidor local de la Liga de Voleibol Valdiviana "L.D.V.V".

Uso: ejecuta este archivo con Python 3 (python servidor.py) y se abrirá
http://localhost:8000. Los datos se guardan en datos.json, en esta misma carpeta.
"""
import http.server
import json
import os
import shutil
import threading
import time
import webbrowser

DIR = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(DIR, "..", "public", "index.html")
DATA = os.path.join(DIR, "datos.json")
RESPALDOS = os.path.join(DIR, "respaldos")
PORT = 8000
MAX_BYTES = 4_000_000


def respaldar():
    """Copia datos.json a la carpeta respaldos antes de guardar (máximo 1 cada 10 minutos, últimos 30)."""
    if not os.path.exists(DATA):
        return
    os.makedirs(RESPALDOS, exist_ok=True)
    previos = sorted(os.listdir(RESPALDOS))
    if previos and time.time() - os.path.getmtime(os.path.join(RESPALDOS, previos[-1])) < 600:
        return
    shutil.copy2(DATA, os.path.join(RESPALDOS, "datos-" + time.strftime("%Y%m%d-%H%M%S") + ".json"))
    for viejo in sorted(os.listdir(RESPALDOS))[:-30]:
        os.remove(os.path.join(RESPALDOS, viejo))


class Handler(http.server.BaseHTTPRequestHandler):
    def _host_valido(self):
        # Solo se atiende a la propia página local (evita accesos desde otras webs).
        p = self.server.server_port
        return self.headers.get("Host") in ("localhost:%d" % p, "127.0.0.1:%d" % p)

    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self._host_valido():
            return self._send(403, b"Origen no permitido", "text/plain")
        ruta = self.path.split("?", 1)[0]
        if ruta == "/api/datos":
            body = b"{}"
            if os.path.exists(DATA):
                with open(DATA, "rb") as f:
                    body = f.read()
            self._send(200, body, "application/json")
        elif ruta in ("/", "/index.html"):
            with open(HTML, "rb") as f:
                self._send(200, f.read(), "text/html; charset=utf-8")
        else:
            self._send(404, b"No encontrado", "text/plain")

    def do_POST(self):
        if self.path != "/api/datos":
            return self._send(404, b"No encontrado", "text/plain")
        origen = self.headers.get("Origin")
        if not self._host_valido() or (origen is not None and origen != "http://" + self.headers["Host"]):
            return self._send(403, b"Origen no permitido", "text/plain")
        if self.headers.get("Content-Type", "").split(";")[0].strip().lower() != "application/json":
            return self._send(415, b"Se esperaba JSON", "text/plain")
        try:
            largo = int(self.headers.get("Content-Length", 0))
        except ValueError:
            largo = -1
        if not 0 <= largo <= MAX_BYTES:
            return self._send(413, b"Datos demasiado grandes", "text/plain")
        raw = self.rfile.read(largo)
        try:
            datos = json.loads(raw)
            if not isinstance(datos, dict) or not isinstance(datos.get("teams"), list):
                raise ValueError("falta la lista de equipos")
        except ValueError:
            return self._send(400, b"Datos invalidos", "text/plain")
        respaldar()
        tmp = DATA + ".tmp"
        with open(tmp, "wb") as f:
            f.write(raw)
        os.replace(tmp, DATA)  # escritura segura: nunca deja el archivo a medias
        self._send(200, b"ok", "text/plain")

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    if not os.path.exists(HTML):
        raise SystemExit("No se encuentra public/index.html: ejecuta este servidor desde la carpeta local/ del proyecto")
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    url = "http://localhost:%d" % PORT
    print("L.D.V.V activo en " + url)
    print("Datos guardados en: " + DATA)
    print("Cierra esta ventana o presiona Ctrl+C para detener el servidor.")
    threading.Timer(1, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
