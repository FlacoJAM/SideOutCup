"""Seguridad del modo local. Ejecutar: python -m unittest discover tests"""
import http.client
import os
import sys
import tempfile
import threading
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "local"))
import servidor  # noqa: E402

JSON = {"Content-Type": "application/json"}


class Servidor(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        servidor.DATA = os.path.join(self.tmp.name, "datos.json")
        servidor.RESPALDOS = os.path.join(self.tmp.name, "respaldos")
        self.srv = servidor.http.server.ThreadingHTTPServer(("127.0.0.1", 0), servidor.Handler)
        self.port = self.srv.server_port
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        self.tmp.cleanup()

    def pedir(self, metodo, ruta, cuerpo=None, cab=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        c.request(metodo, ruta, cuerpo, cab or {})
        r = c.getresponse()
        r.read()
        c.close()
        return r

    def rechazado(self, cab, codigo):
        self.assertEqual(self.pedir("POST", "/api/datos", '{"teams":[]}', cab).status, codigo)
        self.assertFalse(os.path.exists(servidor.DATA))

    def test_guarda_desde_su_propia_pagina(self):
        for host in ("localhost", "127.0.0.1"):
            cab = dict(JSON, Host=f"{host}:{self.port}", Origin=f"http://{host}:{self.port}")
            self.assertEqual(self.pedir("POST", "/api/datos", '{"teams":[]}', cab).status, 200)

    def test_rechaza_origen_ajeno_y_null(self):
        for origen in ("https://ajeno.example", "null"):
            self.rechazado(dict(JSON, Origin=origen), 403)

    def test_rechaza_host_ajeno(self):
        self.rechazado(dict(JSON, Host="ajeno.example"), 403)
        self.assertEqual(self.pedir("GET", "/api/datos", cab={"Host": "ajeno.example"}).status, 403)

    def test_exige_json(self):
        self.rechazado({"Content-Type": "text/plain"}, 415)

    def test_limita_el_tamano(self):
        self.rechazado(dict(JSON, **{"Content-Length": "4000001"}), 413)
        self.rechazado(dict(JSON, **{"Content-Length": "-1"}), 413)

    def test_no_habilita_cors(self):
        r = self.pedir("GET", "/api/datos", cab={"Origin": "null"})
        self.assertIsNone(r.getheader("Access-Control-Allow-Origin"))

    def test_ruta_con_consulta(self):
        self.assertEqual(self.pedir("GET", "/?modo=publico").status, 200)


if __name__ == "__main__":
    unittest.main()
