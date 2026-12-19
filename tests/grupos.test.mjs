// Torneos de grupos: reglas de la lib y comprobaciones estáticas de public/index.html.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizar, calcularTabla, calcularTablasGrupos, distribuirSerpentin, armarCalendarioGrupos } from "../lib/validacion.mjs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const script = html.slice(html.lastIndexOf("<script>") + 8, html.lastIndexOf("</script>"));
const DIV = "Libre · Competitiva · Masculino";
const eq = (id, extra = {}) => ({ id, name: "E" + id, gen: "Masculino", edad: "Libre", cat: "Competitiva", ...extra });
const teams = ["a", "b", "c", "d"].map((id) => eq(id));
const G = [{ id: "A", nombre: "Grupo A", equipos: ["a", "b"] }, { id: "B", nombre: "Grupo B", equipos: ["c", "d"] }];
const torneo = { id: "t1", nombre: "Copa", division: DIV, bombos: [["a", "b"], ["c", "d"]], grupos: G };

test("tablas por grupo: una tabla independiente por grupo y 'sin resultados' cuando no hay partidos", () => {
  const m = [{ id: "m1", j: 1, a: "a", b: "b", sets: [[25, 10], [25, 12], [25, 9]] }];
  const r = calcularTablasGrupos(torneo, teams, m);
  assert.deepEqual(r.map((g) => g.id), ["A", "B"]);
  assert.deepEqual(r[0].tabla.map((f) => f.t.id), ["a", "b"]);
  assert.equal(r[0].sinResultados, false);
  assert.equal(r[1].sinResultados, true);
});

test("tabla: la victoria limpia da 3 puntos y la de tie-break 2 (y 1 al perdedor)", () => {
  const m = [{ id: "m1", j: 1, a: "a", b: "b", sets: [[25, 10], [25, 12], [25, 9]] }, { id: "m2", j: 1, a: "c", b: "d", sets: [[25, 23], [20, 25], [25, 22], [22, 25], [15, 12]] }];
  const pts = Object.fromEntries(calcularTabla(teams, m).map((f) => [f.t.id, f.pts]));
  assert.deepEqual(pts, { a: 3, b: 0, c: 2, d: 1 });
});

test("serpentín y calendario de grupos: reparten a todos, todos contra todos y descanso si el grupo es impar", () => {
  const d = distribuirSerpentin([["a", "b"], ["c", "d"]], 2);
  assert.equal(d.error, "");
  assert.deepEqual(d.grupos.flatMap((g) => g.equipos).sort(), ["a", "b", "c", "d"]);
  const c = armarCalendarioGrupos([{ id: "A", nombre: "Grupo A", equipos: ["a", "b", "c"] }]).calendario[0];
  const cruces = c.jornadas.flatMap((j) => j.partidos).filter((p) => !p.bye).map((p) => [p.a, p.b].sort().join("-")).sort();
  assert.deepEqual(cruces, ["a-b", "a-c", "b-c"]);
  assert.equal(c.jornadas.filter((j) => j.partidos.some((p) => p.bye)).length, 3);
});

test("campos de torneo (group, tid, gid, sid): se conservan si son válidos y se descartan si son huérfanos o de otro tipo", () => {
  const base = { teams: [eq("a", { group: "A" }), eq("b"), eq("c"), eq("d")], torneos: [torneo] };
  const ok = normalizar({ ...base,
    sched: [{ id: "p1", fecha: "2026-12-20", hora: "09:00", lugar: "Gimnasio", a: "a", b: "b", jor: 1, tid: "t1", gid: "A" }],
    matches: [{ id: "m1", j: 1, a: "a", b: "b", sets: [[25, 10], [25, 12]], sid: "p1", tid: "t1", gid: "A" }] });
  assert.deepEqual(ok.errores, []);
  assert.equal(ok.datos.teams[0].group, "A");
  assert.deepEqual([ok.datos.sched[0].tid, ok.datos.sched[0].gid, ok.datos.matches[0].sid], ["t1", "A", "p1"]);
  const mal = normalizar({ teams: [eq("a", { group: { x: 1 } }), eq("b", { group: 12345 }), eq("c"), eq("d")], torneos: [torneo],
    sched: [{ id: "p1", fecha: "2026-12-20", hora: "09:00", lugar: "G", a: "a", b: "b", jor: 1, tid: { z: 1 }, gid: "Z" }],
    matches: [{ id: "m1", j: 1, a: "a", b: "b", sets: [[25, 10], [25, 12]], tid: "NO-EXISTE", gid: "A", sid: "TAMPOCO" }],
    playoffs: [] });
  assert.deepEqual(mal.errores, [], "limpiar no debe bloquear el guardado");
  assert.deepEqual(mal.datos.teams.map((x) => "group" in x), [false, false, false, false]);
  assert.deepEqual([mal.datos.sched[0].tid, mal.datos.sched[0].gid, mal.datos.matches[0].tid, mal.datos.matches[0].gid, mal.datos.matches[0].sid], [undefined, undefined, undefined, undefined, undefined]);
  const gidMalo = normalizar({ ...base, matches: [{ id: "m1", j: 1, a: "a", b: "b", sets: [[25, 10], [25, 12]], tid: "t1", gid: "ZZ" }] });
  assert.deepEqual([gidMalo.datos.matches[0].tid, gidMalo.datos.matches[0].gid], ["t1", undefined]);
});

test("integridad de torneos: un equipo inexistente o una división distinta invalidan el torneo", () => {
  assert.deepEqual(normalizar({ teams, torneos: [torneo] }).errores, []);
  const fuera = { ...torneo, bombos: [["a", "zz"]], grupos: [{ id: "A", nombre: "Grupo A", equipos: ["a", "zz"] }, G[1]] };
  assert.ok(normalizar({ teams, torneos: [fuera] }).errores.some((e) => /inexistente/.test(e)));
  const otra = { ...torneo, division: "Libre · Competitiva · Femenino" };
  assert.ok(normalizar({ teams, torneos: [otra] }).errores.some((e) => /división/.test(e)));
});

test("página: tablasDivision agrupa por torneo o por el campo Grupo y tolera valores no textuales", () => {
  assert.match(script, /typeof groupTables==='function'\?groupTables:calcularTablasGrupos/);
  assert.match(script, /String\(t\.group==null\?'':t\.group\)\.trim\(\)\.slice\(0,24\)/);
});

test("página: los partidos de grupo se programan, etiquetan y se cargan desde Programación y Resultados", () => {
  assert.match(script, /nuevos\.push\(\{id:uid\(\),fecha:sumarDias\(/);
  assert.match(script, /tid,gid:g\.grupo/);
  for (const n of ["grupoDe", "matchDe", "cardPendGr", "dlgResultadoGrupo", "descargarFixtureGrupos"]) assert.match(script, new RegExp("function " + n + "\\("), n);
  assert.match(script, /data-grs="\$\{s\.id\}"/);
  assert.match(script, /data-trfx="\$\{t\.id\}"/);
});

test("página: los envíos al servidor se encolan, guardan la versión (rev) y atienden el conflicto 409", () => {
  assert.match(script, /function push\(re\)\{if\(enviando\)\{pendiente=true;return enviando\}/);
  assert.match(script, /async function pushUno\(re\)/);
  assert.match(script, /if\(Number\.isInteger\(j\.rev\)\)\{S\.rev=j\.rev/);
  assert.match(script, /if\(r\.status===409\)\{msg\(/);
});

test("página: el resultado de un partido de grupo alimenta la llave y un cambio manual de siembra la desactiva", () => {
  assert.match(script, /function seedsDesdeGrupos\(/);
  assert.match(script, /function syncPO\(k\)\{const po=S\.playoffs\.find\(p=>p\.div===k\);if\(!po\|\|!po\.auto\|\|playoffIniciado\(po\)\)return/);
  assert.match(script, /syncPO\(div\(A\)\)/);
  assert.match(script, /po\.seeds=next;po\.auto=false/);
});

test("página: reglas de integridad al crear, eliminar y editar equipos de un torneo", () => {
  assert.match(script, /Esa división ya tiene un torneo de grupos/);
  assert.match(script, /tors=S\.torneos\.filter\(x=>x\.grupos\.some\(g=>g\.equipos\.includes\(t0\)\)\)/);
  assert.match(script, /El equipo participa en un torneo de grupos\. Elimina ese torneo antes de cambiar/);
  assert.match(script, /S\.sched=S\.sched\.filter\(x=>x\.tid!==d\.trdel\)/);
});

test("página: el CSV del fixture neutraliza celdas que empiezan como fórmula", () => {
  assert.match(script, /if\(\/\^\[=\+\\-@\\t\\r\]\/\.test\(c\)\)c="'"\+c/);
});

test("página: tarjetas de Mejor sacador y Mejor atacante con marco dorado", () => {
  assert.match(script, /class="card dorada"><h2>\$\{t\}<\/h2>/);
  assert.match(html, /\.leader \.card\.dorada\{border:2px solid #f59e0b;padding:15px;box-shadow:0 0 15px rgba\(245,158,11,\.35\)/);
});

test("marca: Side Out Cup · Sistema para crear tus Torneos", () => {
  assert.match(html, /<title>Side Out Cup · Sistema para crear tus Torneos<\/title>/);
  assert.match(script, /nombre:'Side Out Cup',eslogan:'Sistema para crear tus Torneos'/);
  assert.equal(/Valdivi|L\.D\.V\.V/.test(html), false);
});
