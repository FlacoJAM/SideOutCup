import test from "node:test";
import assert from "node:assert/strict";
import { normalizar, logoValido } from "../lib/validacion.mjs";

const eq = (id, extra = {}) => ({ id, name: "Equipo " + id, gen: "Femenino", edad: "Libre", cat: "Competitiva", ...extra });
const partido = (sets) => ({ teams: [eq("a"), eq("b")], matches: [{ id: "m1", j: 1, a: "a", b: "b", sets }] });
const W = [25, 20], L = [18, 25];

test("copias antiguas: campos opcionales ausentes y 'Máster 35+' se normalizan", () => {
  const r = normalizar({ teams: [eq("a", { edad: "Máster 35+" }), eq("b", { edad: "35+" })] });
  assert.deepEqual(r.errores, []);
  assert.deepEqual(r.datos.teams.map((t) => t.edad), ["+30", "+30"]);
  assert.deepEqual(r.datos.sched, []);
});

test("marcadores válidos e inválidos", () => {
  for (const ok of [[W, W], [W, L, W], [W, W, W], [W, W, L, W], [W, L, W, L, [15, 12]]]) assert.deepEqual(normalizar(partido(ok)).errores, [], JSON.stringify(ok));
  for (const mal of [[W, W, L, L], [W, W, W, W], [W], [[25, 25], W], [W, L, W, L, [15, 12], W], "x"]) assert.ok(normalizar(partido(mal)).errores.length > 0, JSON.stringify(mal));
});

test("referencias, identificadores y números", () => {
  assert.ok(normalizar({ teams: [eq("a")], matches: [{ id: "m1", j: 1, a: "a", b: "z", sets: [W, W] }] }).errores.length);
  assert.ok(normalizar({ teams: [eq("a"), eq("a")] }).errores.length, "ids repetidos");
  assert.ok(normalizar({ teams: [eq("a\"><img src=x>")] }).errores.length, "id con HTML");
  assert.ok(normalizar({ teams: [eq("a")], stats: [{ id: "s", j: 1, p: "Ana", t: "a", pj: 1.5, st: 1, ac: 1, at: 1 }] }).errores.length);
  assert.ok(normalizar({ teams: [eq("a")], sched: [{ id: "p", fecha: "2026-02-30", hora: "10:00", lugar: "G", a: "a", b: "a" }] }).errores.length);
});

test("programación: fecha, hora y jornada opcional", () => {
  const base = { id: "p", fecha: "2026-11-14", hora: "16:00", lugar: "Gimnasio A", a: "a", b: "b" };
  const r = normalizar({ teams: [eq("a"), eq("b")], sched: [base] });
  assert.deepEqual(r.errores, []);
  assert.equal(r.datos.sched[0].jor, 0);
  assert.ok(normalizar({ teams: [eq("a"), eq("b")], sched: [{ ...base, hora: "25:00" }] }).errores.length);
});

test("escudos: solo imágenes en base64, sin comillas ni atributos", () => {
  assert.ok(logoValido("data:image/webp;base64,UklGRiQAAABXRUJQ"));
  for (const mal of ['data:image/png;base64,AAAA" onerror="alert(1)', "javascript:alert(1)", "data:text/html;base64,AAAA", "https://x.com/a.png", 123, "data:image/svg+xml;base64,AAAA"]) assert.equal(logoValido(mal), false, String(mal));
});

test("datos de la liga: se normalizan los conocidos y se conservan los campos extra (compatibilidad con versiones futuras)", () => {
  const r = normalizar({ teams: [], liga: { nombre: "Mi liga", eslogan: "Juego limpio", logo: "", extra: "x" }, futuro: "x" });
  assert.deepEqual(r.errores, []);
  assert.deepEqual(r.datos.liga, { nombre: "Mi liga", eslogan: "Juego limpio", logo: "", extra: "x" });
  assert.equal(r.datos.futuro, "x");
  assert.equal(r.datos.schemaVersion, 1);
  assert.ok(normalizar({ teams: [], liga: { nombre: "" } }).errores.length);
});

test("la lista de equipos es obligatoria (una petición vacía no puede vaciar la liga)", () => {
  for (const x of [{}, { verificar: true }, { matches: [] }, { teams: null }]) assert.ok(normalizar(x).errores.length > 0, JSON.stringify(x));
  assert.deepEqual(normalizar({ teams: [] }).errores, []);
});

import { todosContraTodos, armarLlave, marcadorValido, sumarDias, horaMas, RONDAS_PLAYOFF } from "../lib/validacion.mjs";

test("nómina: números y nombres únicos por equipo, rangos y equipo existente", () => {
  const base = { teams: [eq("a"), eq("b")] };
  const j = (id, t, nombre, num) => ({ id, t, nombre, num });
  assert.deepEqual(normalizar({ ...base, players: [j("j1", "a", "Ana", 7), j("j2", "b", "Ana", 7)] }).errores, [], "mismo nombre y número en equipos distintos es válido");
  assert.ok(normalizar({ ...base, players: [j("j1", "a", "Ana", 7), j("j2", "a", "Bea", 7)] }).errores.length, "número repetido");
  assert.ok(normalizar({ ...base, players: [j("j1", "a", "Ana", 7), j("j2", "a", " ana ", 8)] }).errores.length, "nombre repetido sin importar mayúsculas");
  assert.ok(normalizar({ ...base, players: [j("j1", "a", "Ana", 100)] }).errores.length, "número fuera de rango");
  assert.ok(normalizar({ ...base, players: [j("j1", "a", "Ana", 7.5)] }).errores.length, "número no entero");
  assert.ok(normalizar({ ...base, players: [j("j1", "zz", "Ana", 7)] }).errores.length, "equipo inexistente");
  assert.ok(normalizar({ ...base, players: [j("j1", "a", "", 7)] }).errores.length, "nombre vacío");
});

test("estadísticas con jugador de la nómina (pid) y copias antiguas sin pid", () => {
  const base = { teams: [eq("a")], players: [{ id: "j1", t: "a", nombre: "Ana", num: 7 }] };
  const reg = { id: "s1", j: 1, p: "Ana", t: "a", pj: 1, st: 1, ac: 1, at: 1 };
  assert.deepEqual(normalizar({ ...base, stats: [reg] }).errores, [], "sin pid (copias antiguas)");
  const r = normalizar({ ...base, stats: [{ ...reg, pid: "j1" }] });
  assert.deepEqual(r.errores, []);
  assert.equal(r.datos.stats[0].pid, "j1");
  assert.ok(normalizar({ ...base, stats: [{ ...reg, pid: "j9" }] }).errores.length);
});

test("todos contra todos: cada pareja se enfrenta una vez, par e impar, ida y vuelta", () => {
  const parejas = (rs) => rs.flatMap((r) => r.partidos.map(([a, b]) => [a, b].sort().join("-")));
  for (const n of [2, 3, 4, 5, 6, 7, 8]) {
    const ids = Array.from({ length: n }, (_, i) => "e" + i);
    const ida = todosContraTodos(ids, false);
    const esperadas = (n * (n - 1)) / 2;
    assert.equal(parejas(ida).length, esperadas, `${n} equipos: partidos`);
    assert.equal(new Set(parejas(ida)).size, esperadas, `${n} equipos: sin repetir`);
    assert.equal(ida.length, n % 2 ? n : n - 1, `${n} equipos: jornadas`);
    for (const r of ida) {
      const jugando = r.partidos.flat();
      assert.equal(new Set(jugando).size, jugando.length, "un equipo no juega dos veces en la misma jornada");
      if (n % 2) assert.ok(r.libre && !jugando.includes(r.libre), "con número impar descansa uno por jornada");
      else assert.equal(r.libre, null);
    }
    if (n % 2) assert.equal(new Set(ida.map((r) => r.libre)).size, n, "cada equipo descansa una vez");
    const iv = todosContraTodos(ids, true);
    assert.equal(iv.length, ida.length * 2);
    assert.equal(new Set(iv.flatMap((r) => r.partidos.map(([a, b]) => a + ">" + b))).size, esperadas * 2, "ida y vuelta: cada local-visitante distinto");
  }
});

test("fechas y horas del fixture", () => {
  assert.equal(sumarDias("2026-11-14", 7), "2026-11-21");
  assert.equal(sumarDias("2026-12-28", 7), "2027-01-04");
  assert.equal(sumarDias("2028-02-26", 3), "2028-02-29");
  assert.equal(horaMas("16:00", 90), "17:30");
  assert.equal(horaMas("22:30", 90), null);
  assert.equal(horaMas("23:00", 59), "23:59");
});

test("llaves de playoffs: cruces, avance automático y campeón", () => {
  const seeds4 = ["s1", "s2", "s3", "s4"];
  let l = armarLlave(4, seeds4, {});
  assert.deepEqual(l.rondas[0].map((m) => [m.a, m.b]), [["s1", "s4"], ["s2", "s3"]], "1.º vs 4.º y 2.º vs 3.º");
  assert.equal(l.campeon, null);
  const W = [25, 20], L = [18, 25];
  const res = { "r0-m0": { a: "s1", b: "s4", sets: [W, W] }, "r0-m1": { a: "s2", b: "s3", sets: [L, L] } };
  l = armarLlave(4, seeds4, res);
  assert.deepEqual([l.rondas[1][0].a, l.rondas[1][0].b], ["s1", "s3"], "avanzan los ganadores");
  const res2 = { ...res, "r1-m0": { a: "s1", b: "s3", sets: [L, W, L] } };
  l = armarLlave(4, seeds4, res2);
  assert.equal(l.campeon, "s3");
  // si cambia el ganador de un cruce anterior, el resultado de la final deja de valer
  const cambiado = { ...res2, "r0-m0": { a: "s1", b: "s4", sets: [L, L] } };
  l = armarLlave(4, seeds4, cambiado);
  assert.equal(l.campeon, null);
  assert.equal("r1-m0" in l.res, false);
  const seeds8 = Array.from({ length: 8 }, (_, i) => "s" + (i + 1));
  l = armarLlave(8, seeds8, {});
  assert.deepEqual(l.rondas[0].map((m) => [m.a, m.b]), [["s1", "s8"], ["s4", "s5"], ["s2", "s7"], ["s3", "s6"]]);
  assert.equal(l.rondas.length, RONDAS_PLAYOFF[8].length);
  assert.ok(marcadorValido([W, W]) && !marcadorValido([W, W, L, L]));
});

test("playoffs: validación de la llave guardada", () => {
  const teams = ["a", "b", "c", "d"].map((i) => eq(i));
  const po = { id: "p1", div: "Libre · Competitiva · Femenino", size: 4, seeds: ["a", "b", "c", "d"], res: {} };
  assert.deepEqual(normalizar({ teams, playoffs: [po] }).errores, []);
  for (const mal of [
    { ...po, size: 6 }, { ...po, seeds: ["a", "b", "c"] }, { ...po, seeds: ["a", "a", "c", "d"] }, { ...po, seeds: ["a", "b", "c", "zz"] },
    { ...po, div: "cualquier cosa" }, { ...po, res: { "r5-m0": { a: "a", b: "b", sets: [[25, 20], [25, 20]] } } },
    { ...po, res: { "r0-m0": { a: "a", b: "b", sets: [[25, 20], [20, 25], [25, 20], [20, 25]] } } },
  ]) assert.ok(normalizar({ teams, playoffs: [mal] }).errores.length, JSON.stringify(mal).slice(0, 70));
  assert.ok(normalizar({ teams, playoffs: [po, { ...po, id: "p2" }] }).errores.length, "una llave por división");
});

test("género Mixto es válido (equipos y llaves)", () => {
  const r = normalizar({ teams: [eq("a", { gen: "Mixto" }), eq("b", { gen: "Mixto" })], playoffs: [] });
  assert.deepEqual(r.errores, []);
  assert.equal(r.datos.teams[0].gen, "Mixto");
  const po = { id: "p1", div: "Libre · Competitiva · Mixto", size: 4, seeds: [null, null, null, null], res: {} };
  assert.deepEqual(normalizar({ teams: [eq("a")], playoffs: [po] }).errores, []);
});

test("categorías propias: se pueden agregar, renombrar y se validan", () => {
  const cats = ["Libre", "+50", "Master Plata"];
  const ok = normalizar({ categorias: cats, teams: [eq("a", { edad: "+50" }), eq("b", { edad: "Master Plata" })] });
  assert.deepEqual(ok.errores, []);
  assert.deepEqual(ok.datos.categorias, cats);
  assert.ok(normalizar({ categorias: cats, teams: [eq("a", { edad: "+40" })] }).errores.length, "una categoría que ya no existe es inválida");
  assert.ok(normalizar({ categorias: ["Libre", "libre"], teams: [] }).errores.length, "repetida sin importar mayúsculas");
  assert.ok(normalizar({ categorias: ["a|b"], teams: [] }).errores.length, 'no admite "|"');
  assert.ok(normalizar({ categorias: ["a · b"], teams: [] }).errores.length, 'no admite " · "');
  assert.ok(normalizar({ categorias: ["x".repeat(25)], teams: [] }).errores.length, "más de 24 caracteres");
  assert.ok(normalizar({ categorias: [], teams: [] }).errores.length, "al menos una");
  assert.ok(normalizar({ categorias: "Libre", teams: [] }).errores.length);
  // sin categorías en los datos se usan las predefinidas (copias antiguas)
  const viejo = normalizar({ teams: [eq("a", { edad: "Newcom" })] });
  assert.deepEqual(viejo.errores, []);
  assert.ok(viejo.datos.categorias.includes("Newcom") && viejo.datos.categorias.includes("+30"));
  // las llaves usan los nombres vigentes de las categorías
  const po = { id: "p1", div: "+50 · Competitiva · Masculino", size: 4, seeds: [null, null, null, null], res: {} };
  assert.deepEqual(normalizar({ categorias: cats, teams: [eq("a")], playoffs: [po] }).errores, []);
  assert.ok(normalizar({ teams: [eq("a")], playoffs: [po] }).errores.length, "+50 no existe en las predefinidas");
});

test("panel del escudo en el encabezado de la liga", () => {
  const liga = (panel) => ({ teams: [], liga: { nombre: "Mi liga", eslogan: "", logo: "", panel } });
  const img = "data:image/webp;base64,UklGRiQAAABXRUJQ";
  const r = normalizar(liga({ mostrar: true, logo: img, leyenda: "Escudo oficial" }));
  assert.deepEqual(r.errores, []);
  assert.deepEqual(r.datos.liga.panel, { mostrar: true, logo: img, leyenda: "Escudo oficial" });
  assert.deepEqual(normalizar(liga({ mostrar: false })).datos.liga.panel, { mostrar: false, logo: "", leyenda: "" });
  assert.equal("panel" in normalizar({ teams: [], liga: { nombre: "L" } }).datos.liga, false, "sin panel configurado");
  for (const mal of [{ mostrar: "si" }, { mostrar: true, logo: 'data:image/png;base64,AA" onerror="x' }, { mostrar: true, leyenda: "x".repeat(61) }, "texto", { logo: img }])
    assert.ok(normalizar(liga(mal)).errores.length, JSON.stringify(mal).slice(0, 50));
});

import { armarCalendario, turnosDelDia, MAX_PARTIDOS_JORNADA } from "../lib/validacion.mjs";

const equiposN = (n) => Array.from({ length: n }, (_, i) => "e" + i);
const claveRonda = (ps) => ps.map((p) => [p.a, p.b].sort().join("-"));

test("turnos de 1 hora desde la hora de inicio hasta la del último turno, ambas inclusive", () => {
  assert.deepEqual(turnosDelDia("08:00", "18:00"), ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"]);
  assert.equal(turnosDelDia("08:00", "22:00").length, 15, "valores por defecto");
  assert.equal(turnosDelDia("08:00", "08:00").length, 1);
  assert.equal(turnosDelDia("08:30", "11:00").join(" "), "08:30 09:30 10:30");
  assert.equal(turnosDelDia("18:00", "08:00").length, 0, "fin anterior al inicio");
  assert.ok(armarCalendario({ equipos: equiposN(4), inicio: "18:00", fin: "08:00", canchas: 1 }).error);
});

test("calendario: cada cruce se programa exactamente una vez (ida) o dos con local y visitante invertidos (ida y vuelta)", () => {
  for (const n of [2, 3, 4, 5, 6, 8, 11]) for (const canchas of [1, 2, 3]) {
    const ida = armarCalendario({ equipos: equiposN(n), idaYVuelta: false, inicio: "08:00", fin: "22:00", canchas });
    const todos = ida.jornadas.flatMap((j) => j.partidos);
    assert.equal(todos.length, (n * (n - 1)) / 2, `${n} equipos, ${canchas} canchas`);
    assert.equal(new Set(claveRonda(todos)).size, todos.length, "sin cruces repetidos");
    const iv = armarCalendario({ equipos: equiposN(n), idaYVuelta: true, inicio: "08:00", fin: "22:00", canchas });
    const dobles = iv.jornadas.flatMap((j) => j.partidos);
    assert.equal(dobles.length, n * (n - 1));
    assert.equal(new Set(dobles.map((p) => p.a + ">" + p.b)).size, dobles.length, "local-visitante distintos");
  }
});

test("calendario: máximo 3 partidos por equipo por jornada y nunca dos a la misma hora", () => {
  for (const n of [4, 6, 8, 10]) for (const canchas of [1, 2, 4]) {
    const { jornadas } = armarCalendario({ equipos: equiposN(n), idaYVuelta: true, inicio: "08:00", fin: "22:00", canchas });
    for (const j of jornadas) {
      const cuenta = {};
      const porHora = {};
      for (const p of j.partidos) {
        for (const e of [p.a, p.b]) {
          cuenta[e] = (cuenta[e] || 0) + 1;
          const k = p.hora + "|" + e;
          assert.equal(porHora[k], undefined, `${e} juega dos veces a las ${p.hora}`);
          porHora[k] = 1;
        }
      }
      assert.ok(Object.values(cuenta).every((c) => c <= MAX_PARTIDOS_JORNADA), `jornada ${j.n}`);
    }
  }
});

test("calendario: se llena la jornada al máximo (turnos × canchas) antes de abrir la siguiente", () => {
  // 8 equipos, 1 cancha, 08:00-18:00: 11 turnos -> la jornada 1 usa los 11 cupos
  const a = armarCalendario({ equipos: equiposN(8), idaYVuelta: true, inicio: "08:00", fin: "18:00", canchas: 1 });
  assert.equal(a.jornadas[0].partidos.length, 11);
  assert.deepEqual(a.jornadas[0].partidos.map((p) => p.hora), turnosDelDia("08:00", "18:00"), "sin turnos vacíos entre medio");
  assert.ok(a.jornadas.slice(0, -1).every((j) => j.partidos.length === 11), "todas llenas salvo la última");
  // 12 equipos, 2 canchas, 08:00-12:00: 5 turnos x 2 = 10 cupos por jornada
  const b = armarCalendario({ equipos: equiposN(12), idaYVuelta: false, inicio: "08:00", fin: "12:00", canchas: 2 });
  assert.equal(b.jornadas[0].partidos.length, 10);
  assert.deepEqual([...new Set(b.jornadas[0].partidos.map((p) => p.cancha))].sort(), [1, 2], "asigna Cancha 1 y Cancha 2 en el mismo turno");
  for (const h of turnosDelDia("08:00", "12:00")) assert.equal(b.jornadas[0].partidos.filter((p) => p.hora === h).length, 2);
  // pocos equipos: el límite de 3 partidos por equipo cierra la jornada antes de llenar los turnos
  const c = armarCalendario({ equipos: equiposN(4), idaYVuelta: true, inicio: "08:00", fin: "22:00", canchas: 2 });
  assert.equal(c.jornadas[0].partidos.length, 6, "4 equipos x 3 partidos / 2");
  assert.equal(c.jornadas.reduce((n, j) => n + j.partidos.length, 0), 12);
});

test("calendario: prioridad de descanso entre turnos consecutivos", () => {
  const { jornadas } = armarCalendario({ equipos: equiposN(4), idaYVuelta: false, inicio: "08:00", fin: "12:00", canchas: 1 });
  const [t1, t2] = jornadas[0].partidos;
  assert.equal(new Set([t1.a, t1.b, t2.a, t2.b]).size, 4, "el segundo turno usa a los equipos que descansaron");
  // con 6 equipos, 1 cancha: los primeros 3 turnos no repiten equipos
  const seis = armarCalendario({ equipos: equiposN(6), idaYVuelta: false, inicio: "08:00", fin: "22:00", canchas: 1 }).jornadas[0].partidos;
  assert.equal(new Set(seis.slice(0, 3).flatMap((p) => [p.a, p.b])).size, 6);
  // solo cuando no hay otros cruces válidos se permiten turnos seguidos
  const dos = armarCalendario({ equipos: equiposN(2), idaYVuelta: true, inicio: "08:00", fin: "10:00", canchas: 1 });
  assert.equal(dos.jornadas.length, 1, "con 2 equipos la única forma de llenar la jornada es repetir el cruce ese día");
  assert.equal(dos.jornadas[0].partidos.length, 2);
});

test("calendario: en ida y vuelta la vuelta nunca va antes que su ida y no se repite el cruce el mismo día si hay alternativas", () => {
  const { jornadas } = armarCalendario({ equipos: equiposN(8), idaYVuelta: true, inicio: "08:00", fin: "18:00", canchas: 1 });
  const orden = [];
  jornadas.forEach((j) => j.partidos.forEach((p) => orden.push({ ...p, n: j.n })));
  const pos = (a, b) => orden.findIndex((p) => p.a === a && p.b === b);
  for (const p of orden) assert.ok(pos(p.b, p.a) >= 0, "cada cruce tiene su ida y su vuelta");
  const primera = new Set();
  const dosVeces = {};
  for (const p of orden) {
    const c = [p.a, p.b].sort().join("|");
    if (!primera.has(c)) { primera.add(c); dosVeces[c] = p; }
    else assert.ok(p.a === dosVeces[c].b && p.b === dosVeces[c].a, "la segunda aparición del cruce es la vuelta, con local y visitante invertidos");
  }
  // la vuelta (visitante-local invertido) siempre aparece después de la ida: la ida es la primera de las dos apariciones del cruce
  const vistos = new Set();
  for (const p of orden) {
    const clave = [p.a, p.b].sort().join("|");
    if (!vistos.has(clave)) vistos.add(clave);
  }
  assert.equal(vistos.size, 28);
  const j1 = jornadas[0].partidos.map((p) => [p.a, p.b].sort().join("|"));
  assert.equal(new Set(j1).size, j1.length, "la jornada 1 no repite cruces: hay alternativas de sobra");
  // con muy pocos equipos la jornada se llena igual (única forma de usar los cupos), sin romper el límite de 3
  const dos = armarCalendario({ equipos: equiposN(2), idaYVuelta: true, inicio: "08:00", fin: "10:00", canchas: 1 });
  assert.equal(dos.jornadas.reduce((n, j) => n + j.partidos.length, 0), 2);
});

test("calendario: una jornada solo se cierra si está llena o si ningún pendiente cabe sin romper el límite de 3 o el choque de hora", () => {
  for (const [n, iv, ini, fin, canchas] of [[8, true, "08:00", "18:00", 1], [8, false, "08:00", "22:00", 1], [12, false, "08:00", "12:00", 2], [12, true, "08:00", "22:00", 3], [6, true, "08:00", "22:00", 1], [7, true, "08:00", "18:00", 2], [5, true, "08:00", "22:00", 2], [10, true, "08:00", "20:00", 4]]) {
    const { jornadas } = armarCalendario({ equipos: equiposN(n), idaYVuelta: iv, inicio: ini, fin, canchas });
    const turnos = turnosDelDia(ini, fin), cupos = turnos.length * canchas;
    const cronologico = jornadas.flatMap((k) => k.partidos.map((p) => ({ ...p, n: k.n })));
    const indice = (a, b) => cronologico.findIndex((p) => p.a === a && p.b === b);
    jornadas.slice(0, -1).forEach((j) => {
      if (j.partidos.length === cupos) return; // jornada llena
      const cuenta = {};
      j.partidos.forEach((p) => { cuenta[p.a] = (cuenta[p.a] || 0) + 1; cuenta[p.b] = (cuenta[p.b] || 0) + 1; });
      const ocupa = (h, e) => j.partidos.some((p) => p.hora === h && (p.a === e || p.b === e));
      const libres = (h) => canchas - j.partidos.filter((p) => p.hora === h).length;
      for (const m of cronologico.filter((p) => p.n > j.n)) {
        const cabe = (cuenta[m.a] || 0) < MAX_PARTIDOS_JORNADA && (cuenta[m.b] || 0) < MAX_PARTIDOS_JORNADA
          && turnos.some((h) => libres(h) > 0 && !ocupa(h, m.a) && !ocupa(h, m.b));
        if (!cabe) continue;
        // única excepción: una vuelta cuya ida se programó en una jornada posterior (no puede ir antes que su ida)
        const inversa = indice(m.b, m.a);
        const esVueltaConIdaPosterior = iv && inversa >= 0 && inversa < indice(m.a, m.b) === false && cronologico[inversa].n > j.n;
        assert.ok(esVueltaConIdaPosterior, `jornada ${j.n} (${n} equipos, ${canchas} canchas): el cruce ${m.a}-${m.b} cabía en un hueco y quedó para después`);
      }
    });
  }
});

test("fecha con mes o día fuera de rango se rechaza sin lanzar excepción", () => {
  for (const fecha of ["2026-13-45", "2026-00-10", "2026-01-00"]) {
    const r = normalizar({ teams: [], sched: [{ id: "p", fecha, hora: "10:00", lugar: "G" }] });
    assert.ok(r.errores.some((e) => e.includes("la fecha")), fecha);
  }
});
