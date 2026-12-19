// Pruebas de la API /api/datos con un almacén en memoria (sin Netlify).
import test from "node:test";
import assert from "node:assert/strict";
import { crearManejador } from "../lib/ldvv.mjs";

const nuevoAlmacen = () => {
  const m = new Map();
  return { m, get: async (k) => (m.has(k) ? m.get(k) : null), set: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } };
};
const montar = () => {
  const alm = nuevoAlmacen();
  const h = crearManejador({ almacen: () => alm, clave: () => "k" });
  const llamar = async (metodo, ruta, cuerpo, clave) => {
    const r = await h(new Request("http://x" + ruta, {
      method: metodo,
      headers: { "Content-Type": "application/json", ...(clave ? { "x-clave": clave } : {}) },
      body: cuerpo === undefined ? undefined : typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
    }));
    return { s: r.status, j: await r.json() };
  };
  return { alm, llamar };
};
const liga = (n = 2) => ({
  teams: Array.from({ length: n }, (_, i) => ({ id: "t" + i, name: "Equipo " + i, gen: "Masculino", edad: "Libre", cat: "Competitiva" })),
  matches: [], stats: [], sched: [],
});

test("lectura pública sin clave; escritura y lista de respaldos exigen clave", async () => {
  const { llamar } = montar();
  assert.equal((await llamar("GET", "/api/datos")).s, 200);
  assert.equal((await llamar("POST", "/api/datos", liga())).s, 401);
  assert.equal((await llamar("POST", "/api/datos", liga(), "mala")).s, 401);
  assert.equal((await llamar("GET", "/api/datos?respaldos=1")).s, 401);
  assert.equal((await llamar("POST", "/api/datos?accion=respaldo", {})).s, 401);
  assert.equal((await llamar("POST", "/api/datos?accion=restaurar&id=abc")).s, 401);
});

test("la lista de respaldos siempre es un arreglo", async () => {
  const { llamar } = montar();
  const r = await llamar("GET", "/api/datos?respaldos=1", undefined, "k");
  assert.equal(r.s, 200);
  assert.ok(Array.isArray(r.j));
});

test("rechaza datos inválidos sin tocar lo guardado (caso de la auditoría: matches: 123)", async () => {
  const { llamar } = montar();
  await llamar("POST", "/api/datos", liga(), "k");
  const antes = (await llamar("GET", "/api/datos")).j;
  for (const malo of [
    { teams: [], matches: 123 },
    { teams: "x" },
    [],
    { ...liga(), matches: [{ id: "m1", j: 1, a: "t0", b: "noexiste", sets: [[25, 20], [25, 18]] }] },
    { ...liga(), stats: [{ id: "s1", j: 1, p: "Ana", t: "t0", pj: "uno", st: 1, ac: 1, at: 1 }] },
    { teams: [{ id: "t1", name: "A", gen: "Masculino", edad: "Libre", cat: "Competitiva" }, { id: "t1", name: "B", gen: "Masculino", edad: "Libre", cat: "Competitiva" }] },
    { teams: [{ id: "t1", name: "A", gen: "Masculino", edad: "Libre", cat: "Competitiva", logo: 'data:image/png;base64,AAAA" onerror="alert(1)' }] },
    { teams: [{ id: "t1", name: "A", gen: "Alienígena", edad: "Libre", cat: "Competitiva" }] },
  ]) {
    const r = await llamar("POST", "/api/datos", malo, "k");
    assert.equal(r.s, 400, JSON.stringify(malo).slice(0, 80));
    assert.ok(Array.isArray(r.j.detalles) && r.j.detalles.length > 0, "explica el error");
  }
  assert.equal((await llamar("POST", "/api/datos", "{no es json", "k")).s, 400);
  assert.deepEqual((await llamar("GET", "/api/datos")).j, antes, "lo guardado no cambió");
});

test("límite de tamaño medido en bytes", async () => {
  const { llamar } = montar();
  const grande = liga(1); grande.teams[0].name = "ñ".repeat(2_100_000);
  assert.equal((await llamar("POST", "/api/datos", grande, "k")).s, 413);
});

test("guarda el estado anterior como respaldo automático (máximo uno cada 10 minutos)", async () => {
  const { llamar } = montar();
  await llamar("POST", "/api/datos", liga(1), "k");
  assert.equal((await llamar("GET", "/api/datos?respaldos=1", undefined, "k")).j.length, 0, "el primer guardado no tiene estado anterior");
  await llamar("POST", "/api/datos", liga(2), "k");
  await llamar("POST", "/api/datos", liga(3), "k");
  const lista = (await llamar("GET", "/api/datos?respaldos=1", undefined, "k")).j;
  assert.equal(lista.length, 1);
  assert.equal(lista[0].tipo, "auto");
  assert.equal(lista[0].equipos, 1, "contiene el estado ANTERIOR");
});

test("respaldo manual, restauración y deshacer; la restauración conserva el estado previo", async () => {
  const { llamar } = montar();
  await llamar("POST", "/api/datos", liga(3), "k");
  const c = await llamar("POST", "/api/datos?accion=respaldo", { nombre: "Antes de la jornada 5" }, "k");
  assert.equal(c.s, 200);
  await llamar("POST", "/api/datos", liga(10), "k");
  let lista = (await llamar("GET", "/api/datos?respaldos=1", undefined, "k")).j;
  const manual = lista.find((e) => e.tipo === "manual");
  assert.equal(manual.nombre, "Antes de la jornada 5");
  assert.equal(manual.equipos, 3);
  assert.equal((await llamar("POST", "/api/datos?accion=restaurar&id=" + manual.id, undefined, "k")).s, 200);
  assert.equal((await llamar("GET", "/api/datos")).j.teams.length, 3);
  lista = (await llamar("GET", "/api/datos?respaldos=1", undefined, "k")).j;
  assert.equal(lista[0].tipo, "previo");
  assert.equal(lista[0].equipos, 10, "el estado previo quedó guardado");
  await llamar("POST", "/api/datos?accion=restaurar&id=" + lista[0].id, undefined, "k");
  assert.equal((await llamar("GET", "/api/datos")).j.teams.length, 10, "se puede deshacer");
});

test("restaurar: id malicioso, inexistente o respaldo que no pasa la validación", async () => {
  const { llamar, alm } = montar();
  await llamar("POST", "/api/datos", liga(2), "k");
  assert.equal((await llamar("POST", "/api/datos?accion=restaurar&id=../../x", undefined, "k")).s, 400);
  assert.equal((await llamar("POST", "/api/datos?accion=restaurar&id=zzzz", undefined, "k")).s, 404);
  alm.m.set("respaldo/malo1", JSON.stringify({ teams: [], matches: 123 }));
  const r = await llamar("POST", "/api/datos?accion=restaurar&id=malo1", undefined, "k");
  assert.equal(r.s, 422);
  assert.equal((await llamar("GET", "/api/datos")).j.teams.length, 2, "no se tocó el estado actual");
});

test("la verificación antigua de clave ({verificar:true}) no escribe nada", async () => {
  const { llamar } = montar();
  await llamar("POST", "/api/datos", liga(2), "k");
  assert.equal((await llamar("POST", "/api/datos", '{"verificar":true}', "k")).s, 400);
  assert.equal((await llamar("GET", "/api/datos")).j.teams.length, 2);
});

test("poda: conserva 30 automáticos y no deja blobs huérfanos", async () => {
  const { llamar, alm } = montar();
  await llamar("POST", "/api/datos", liga(1), "k");
  const idx = [];
  for (let i = 0; i < 40; i++) {
    alm.m.set("respaldo/old" + i, JSON.stringify(liga(1)));
    idx.push({ id: "old" + i, fecha: new Date(2020, 0, 1 + i).toISOString(), tipo: "auto", equipos: 1, partidos: 0, programados: 0, registros: 0 });
  }
  alm.m.set("respaldos-indice", JSON.stringify(idx));
  await llamar("POST", "/api/datos", liga(2), "k");
  const lista = (await llamar("GET", "/api/datos?respaldos=1", undefined, "k")).j;
  assert.equal(lista.filter((e) => e.tipo === "auto").length, 30);
  assert.equal([...alm.m.keys()].filter((k) => k.startsWith("respaldo/")).length, lista.length);
});

test("usa siempre la misma clave de datos", async () => {
  const { llamar, alm } = montar();
  await llamar("POST", "/api/datos", liga(2), "k");
  assert.ok(alm.m.has("datos"));
  assert.deepEqual(JSON.parse(alm.m.get("datos")).teams.map((t) => t.id), ["t0", "t1"]);
});

const conNomina = () => ({
  ...liga(2),
  players: [{ id: "j1", t: "t0", nombre: "Ana Pérez", num: 7 }, { id: "j2", t: "t0", nombre: "Bea Soto", num: 9 }],
  stats: [{ id: "s1", j: 1, p: "Ana Pérez", pid: "j1", t: "t0", pj: 1, st: 2, ac: 3, at: 4 }],
});

test("la nómina es privada: la vista pública no recibe jugadores ni pid, el administrador sí", async () => {
  const { llamar } = montar();
  assert.equal((await llamar("POST", "/api/datos", conNomina(), "k")).s, 200);
  const publico = (await llamar("GET", "/api/datos")).j;
  assert.equal("players" in publico, false);
  assert.equal(publico.stats.length, 1);
  assert.equal("pid" in publico.stats[0], false);
  assert.equal(publico.stats[0].p, "Ana Pérez", "el nombre del registro se conserva");
  const admin = (await llamar("GET", "/api/datos", undefined, "k")).j;
  assert.equal(admin.players.length, 2);
  assert.equal(admin.stats[0].pid, "j1");
  const clavMala = (await llamar("GET", "/api/datos", undefined, "mala")).j;
  assert.equal("players" in clavMala, false, "una clave incorrecta se trata como público");
});

test("guardar sin enviar la nómina conserva la existente; enviarla vacía la reemplaza", async () => {
  const { llamar } = montar();
  await llamar("POST", "/api/datos", conNomina(), "k");
  const sinNomina = { ...liga(2) };
  assert.equal((await llamar("POST", "/api/datos", sinNomina, "k")).s, 200);
  assert.equal((await llamar("GET", "/api/datos", undefined, "k")).j.players.length, 2, "se conservó");
  assert.equal((await llamar("POST", "/api/datos", { ...liga(2), players: [] }, "k")).s, 200);
  assert.equal((await llamar("GET", "/api/datos", undefined, "k")).j.players.length, 0, "vaciada a propósito");
});

test("rechaza registros que apuntan a un jugador inexistente o de otro equipo", async () => {
  const { llamar } = montar();
  const base = conNomina();
  const malo1 = { ...base, stats: [{ ...base.stats[0], pid: "nadie" }] };
  const malo2 = { ...base, stats: [{ ...base.stats[0], t: "t1" }] };
  assert.equal((await llamar("POST", "/api/datos", malo1, "k")).s, 400);
  assert.equal((await llamar("POST", "/api/datos", malo2, "k")).s, 400);
});

test("sin LDVV_CLAVE configurada nadie puede escribir ni ver respaldos", async () => {
  const h = crearManejador({ almacen: nuevoAlmacen, clave: () => undefined });
  for (const req of [
    new Request("http://x/api/datos", { method: "POST", headers: { "x-clave": "undefined" }, body: "{}" }),
    new Request("http://x/api/datos?respaldos=1"),
  ]) assert.equal((await h(req)).status, 500);
});
