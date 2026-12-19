// Endurecimiento de la API: vista pública con lista blanca, fallos del almacén, conflictos de versión y respaldos.
import test from "node:test";
import assert from "node:assert/strict";
import { crearManejador, proyeccionPublica } from "../lib/ldvv.mjs";

const mem = () => { const m = new Map(); return { m, get: async (k) => (m.has(k) ? m.get(k) : null), set: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }; };
const eq = (id, x = {}) => ({ id, name: "E" + id, gen: "Masculino", edad: "Libre", cat: "Competitiva", ...x });
const montar = (store = mem(), k = "clave-larga-de-prueba") => {
  const h = crearManejador({ almacen: () => store, clave: () => k });
  const llamar = async (metodo, qs = "", cuerpo, clave) => {
    const r = await h(new Request("http://x/api/datos" + qs, { method: metodo, headers: { "x-clave": clave ?? "", "content-type": "application/json" }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) }));
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* no JSON */ }
    return { s: r.status, t, j, cab: r.headers };
  };
  return { store, llamar, k };
};

test("vista pública: lista blanca (sin campos desconocidos, contactos ni nómina) y sin pid", async () => {
  const { llamar, k } = montar();
  const datos = { teams: [eq("a", { email: "dt@correo.cl" }), eq("b")], players: [{ id: "j1", t: "a", nombre: "Ana Pérez", num: 7 }],
    stats: [{ id: "s1", j: 1, p: "Ana Pérez", pid: "j1", t: "a", pj: 1, st: 3, ac: 2, at: 5 }], notasPrivadas: "x", liga: { nombre: "L", eslogan: "", logo: "", contacto: "admin@correo.cl" } };
  assert.equal((await llamar("POST", "", datos, k)).s, 200);
  const pub = (await llamar("GET")).j;
  assert.equal("players" in pub, false);
  assert.equal("notasPrivadas" in pub, false);
  assert.equal("email" in pub.teams[0], false);
  assert.equal("contacto" in pub.liga, false);
  assert.equal("pid" in pub.stats[0], false);
  assert.equal(pub.stats[0].p, "Ana Pérez");
  const adm = (await llamar("GET", "", undefined, k)).j;
  assert.equal(adm.teams[0].email, "dt@correo.cl", "el administrador sí recibe todo");
  assert.deepEqual(Object.keys(proyeccionPublica({ teams: [], players: [1], zzz: 1 })), ["teams"]);
});

test("datos guardados dañados: la vista pública no recibe el texto crudo", async () => {
  const { store, llamar } = montar();
  store.m.set("datos", '{"players":[{"nombre":"Secreto"}],"roto":');
  const r = await llamar("GET");
  assert.equal(r.s, 500);
  assert.equal(r.t.includes("Secreto"), false);
});

test("almacén caído: responde 503 JSON con Retry-After y sin detalles internos", async () => {
  const roto = { get: async () => { throw new Error("detalle interno secreto"); }, set: async () => {}, delete: async () => {} };
  const { llamar } = montar(roto);
  const r = await llamar("GET");
  assert.equal(r.s, 503);
  assert.equal(r.cab.get("retry-after"), "5");
  assert.equal(r.t.includes("secreto"), false);
});

test("las respuestas llevan nosniff y no se guardan en caché", async () => {
  const { llamar } = montar();
  const r = await llamar("GET");
  assert.equal(r.cab.get("x-content-type-options"), "nosniff");
  assert.equal(r.cab.get("cache-control"), "no-store");
});

test("conflictos: guardar con una versión (rev) vieja devuelve 409 y no pisa lo nuevo", async () => {
  const { llamar, k } = montar();
  const a = await llamar("POST", "", { teams: [eq("a")] }, k);
  assert.equal(a.j.rev, 1);
  const cargaA = (await llamar("GET", "", undefined, k)).j, cargaB = (await llamar("GET", "", undefined, k)).j;
  assert.equal(cargaA.rev, 1);
  const guardaA = await llamar("POST", "", { ...cargaA, teams: [eq("a"), eq("b")] }, k);
  assert.equal(guardaA.s, 200); assert.equal(guardaA.j.rev, 2);
  const guardaB = await llamar("POST", "", { ...cargaB, teams: [eq("a"), eq("c")] }, k);
  assert.equal(guardaB.s, 409);
  assert.deepEqual((await llamar("GET", "", undefined, k)).j.teams.map((t) => t.id), ["a", "b"]);
  const recarga = (await llamar("GET", "", undefined, k)).j;
  assert.equal((await llamar("POST", "", { ...recarga, teams: [eq("a")] }, k)).s, 200);
});

test("compatibilidad: guardar sin rev sigue funcionando y restaurar sube la versión", async () => {
  const { llamar, k } = montar();
  assert.equal((await llamar("POST", "", { teams: [eq("a")] }, k)).j.rev, 1);
  assert.equal((await llamar("POST", "", { teams: [eq("a"), eq("b")] }, k)).j.rev, 2);
  const { id } = (await llamar("POST", "?accion=respaldo", {}, k)).j;
  const r = await llamar("POST", "?accion=restaurar&id=" + id, undefined, k);
  assert.equal(r.s, 200); assert.equal(r.j.rev, 3);
});
