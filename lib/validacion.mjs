// Validación y cálculos compartidos de la liga.
// Fuente única: la usa la función de Netlify y se incrusta en public/index.html
// (con `npm run incrustar`). No tiene dependencias.
export const GEN = ["Femenino", "Masculino", "Mixto"];
// Categorías predefinidas. La lista real es editable y viaja en los datos ("categorias").
export const EDAD_BASE = ["Libre", "+30", "+40", "Newcom", "Sub-12", "Sub-14", "Sub-16", "Sub-18", "Sub-21"];
export const CAT = ["Competitiva", "Recreativa", "Primera", "Segunda"];

const LIM = { categorias: 40, equipos: 300, jugadores: 5000, partidos: 5000, programados: 5000, registros: 10000, playoffs: 100, logo: 200000 };
const RE_ID = /^[A-Za-z0-9_-]{1,40}$/;
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const RE_LOGO = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+\/]+={0,2}$/;

export const logoValido = (s) => typeof s === "string" && s.length <= LIM.logo && RE_LOGO.test(s);

// ---------- Cálculos compartidos: marcadores, fixture automático y playoffs ----------

// Sets ganados por cada lado: [local, visitante].
export function setsGanados(sets) {
  let a = 0, b = 0;
  for (const s of sets) { if (s[0] > s[1]) a++; else b++; }
  return [a, b];
}

// Marcador válido: de 2 a 5 sets, sin empates en un set, y victoria 2-0, 2-1, 3-0, 3-1 o 3-2.
export function marcadorValido(sets) {
  const entero = (v) => Number.isInteger(v) && v >= 0 && v <= 99;
  if (!Array.isArray(sets) || sets.length < 2 || sets.length > 5) return false;
  for (const s of sets) if (!Array.isArray(s) || s.length !== 2 || !entero(s[0]) || !entero(s[1]) || s[0] === s[1]) return false;
  const [a, b] = setsGanados(sets), mx = Math.max(a, b), mn = Math.min(a, b);
  return (mx === 3 && mn <= 2) || (mx === 2 && mn <= 1);
}

export function sumarDias(fecha, dias) {
  const d = new Date(fecha + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

// Suma minutos a "HH:MM". Devuelve null si pasa de las 23:59.
export function horaMas(hora, minutos) {
  const [h, m] = hora.split(":").map(Number);
  const t = h * 60 + m + minutos;
  return t > 1439 ? null : String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
}

// Todos contra todos (método del círculo). Con número impar de equipos descansa uno por jornada.
// Devuelve [{ partidos: [[local, visitante], ...], libre: id | null }, ...].
export function todosContraTodos(ids, idaYVuelta) {
  const t = ids.slice();
  if (t.length % 2) t.push(null);
  const n = t.length, rondas = [];
  for (let r = 0; r < n - 1; r++) {
    const partidos = [];
    let libre = null;
    for (let i = 0; i < n / 2; i++) {
      const a = t[i], b = t[n - 1 - i];
      if (a === null || b === null) { libre = a === null ? b : a; continue; }
      partidos.push((r + i) % 2 ? [b, a] : [a, b]);
    }
    rondas.push({ partidos, libre });
    t.splice(1, 0, t.pop());
  }
  if (!idaYVuelta) return rondas;
  return rondas.concat(rondas.map((x) => ({ partidos: x.partidos.map(([a, b]) => [b, a]), libre: x.libre })));
}

// ---------- Calendario por turnos (fixture automático) ----------

// Máximo de partidos que puede jugar un equipo en una misma jornada.
export const MAX_PARTIDOS_JORNADA = 3;

// Turnos fijos de inicio cada 1 hora, desde `inicio` hasta `fin` (ambos inclusive). Ej.: 08:00 a 18:00 -> 11 turnos.
export function turnosDelDia(inicio, fin) {
  const t = [];
  let h = inicio;
  while (h !== null && h <= fin) { t.push(h); h = horaMas(h, 60); }
  return t;
}

// Reparte todos los cruces de "todos contra todos" en jornadas, turnos y canchas.
// Reglas: se llena la jornada al máximo (turnos × canchas) antes de abrir la siguiente; un equipo juega como
// máximo `maxPorJornada` partidos por jornada y nunca dos a la misma hora; en cada turno se prefieren cruces de
// equipos que no jugaron en el turno anterior (solo si no hay otros válidos se permiten turnos seguidos).
// En "ida y vuelta", la vuelta de un cruce nunca se programa antes que su ida y, mientras haya otros cruces válidos,
// no se repite el mismo cruce el mismo día (solo se permite si es la única forma de llenar la jornada).
// Devuelve { jornadas: [{ n, partidos: [{ a, b, hora, cancha }] }], error }.
export function armarCalendario({ equipos, idaYVuelta, inicio, fin, canchas, maxPorJornada = MAX_PARTIDOS_JORNADA }) {
  const turnos = turnosDelDia(inicio, fin);
  if (!turnos.length) return { jornadas: [], error: "La hora del último turno debe ser igual o posterior a la hora de inicio." };
  const ida = todosContraTodos(equipos, false).flatMap((r) => r.partidos);
  const pendientes = ida.map(([a, b], i) => ({ a, b, vuelta: false, clave: [a, b].sort().join("|"), orden: i }));
  if (idaYVuelta) ida.forEach(([a, b], i) => pendientes.push({ a: b, b: a, vuelta: true, clave: [a, b].sort().join("|"), orden: ida.length + i }));
  const jornadaDeIda = {};
  const restantes = {};
  equipos.forEach((e) => { restantes[e] = 0; });
  pendientes.forEach((m) => { restantes[m.a]++; restantes[m.b]++; });
  const jornadas = [];
  const menor = (x, y) => { for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
  while (pendientes.length) {
    const n = jornadas.length + 1;
    const jugados = {};
    equipos.forEach((e) => { jugados[e] = 0; });
    const partidos = [];
    let turnoAnterior = new Set();
    for (const hora of turnos) {
      const enEsteTurno = new Set();
      for (let cancha = 1; cancha <= canchas; cancha++) {
        let mejor = -1, mejorPuntaje = null;
        pendientes.forEach((m, i) => {
          if (jugados[m.a] >= maxPorJornada || jugados[m.b] >= maxPorJornada) return;
          if (enEsteTurno.has(m.a) || enEsteTurno.has(m.b)) return;
          if (m.vuelta && jornadaDeIda[m.clave] === undefined) return;
          const seguidos = (turnoAnterior.has(m.a) ? 1 : 0) + (turnoAnterior.has(m.b) ? 1 : 0);
          const repite = m.vuelta && jornadaDeIda[m.clave] === n ? 1 : 0;
          const puntaje = [repite, seguidos, -(restantes[m.a] + restantes[m.b]), jugados[m.a] + jugados[m.b], m.orden];
          if (mejorPuntaje === null || menor(puntaje, mejorPuntaje)) { mejor = i; mejorPuntaje = puntaje; }
        });
        if (mejor < 0) break;
        const m = pendientes.splice(mejor, 1)[0];
        partidos.push({ a: m.a, b: m.b, hora, cancha });
        jugados[m.a]++; jugados[m.b]++; restantes[m.a]--; restantes[m.b]--;
        enEsteTurno.add(m.a); enEsteTurno.add(m.b);
        if (!m.vuelta) jornadaDeIda[m.clave] = n;
      }
      turnoAnterior = enEsteTurno;
    }
    if (!partidos.length) return { jornadas, error: "No fue posible programar los partidos restantes con estas reglas." };
    jornadas.push({ n, partidos });
  }
  return { jornadas, error: "" };
}

// Llaves eliminatorias de 4 u 8 equipos. `seeds` son los ids por cabeza de serie (1.º, 2.º, ...).
export const RONDAS_PLAYOFF = { 4: ["Semifinal", "Final"], 8: ["Cuartos de final", "Semifinal", "Final"] };
const PARES_PLAYOFF = { 4: [[0, 3], [1, 2]], 8: [[0, 7], [3, 4], [1, 6], [2, 5]] };

// Calcula la llave a partir de las cabezas de serie y los resultados guardados.
// Un resultado solo cuenta si sus equipos siguen siendo los de ese cruce.
export function armarLlave(size, seeds, res) {
  const nr = RONDAS_PLAYOFF[size].length, rondas = [], vigentes = {};
  let previos = PARES_PLAYOFF[size].map(([i, j]) => [seeds[i] || null, seeds[j] || null]);
  for (let r = 0; r < nr; r++) {
    const ronda = previos.map(([a, b], i) => {
      const key = `r${r}-m${i}`, x = res && res[key];
      const ok = !!(x && a && b && x.a === a && x.b === b && marcadorValido(x.sets));
      let ganador = null;
      if (ok) { const [sa, sb] = setsGanados(x.sets); ganador = sa > sb ? a : b; vigentes[key] = x; }
      return { key, a, b, sets: ok ? x.sets : null, ganador };
    });
    rondas.push(ronda);
    if (r < nr - 1) { previos = []; for (let i = 0; i < ronda.length; i += 2) previos.push([ronda[i].ganador, ronda[i + 1].ganador]); }
  }
  return { rondas, campeon: rondas[nr - 1][0].ganador, res: vigentes };
}

// ---------- Validación y normalización ----------

// Devuelve { datos, errores }. `datos` solo contiene registros válidos y solo los
// campos conocidos. Si `errores` no está vacío, quien guarda o importa debe rechazar.
export function normalizar(d) {
  const errores = [];
  const falla = (m) => { if (errores.length < 50) errores.push(m); };
  const out = { categorias: EDAD_BASE.slice(), teams: [], players: [], matches: [], stats: [], sched: [], playoffs: [] };
  if (!d || typeof d !== "object" || Array.isArray(d)) {
    return { datos: out, errores: ["El contenido no es un objeto de datos válido."] };
  }
  const obj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  const ent = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const txt = (v, a, b) => typeof v === "string" && v.trim().length >= a && v.trim().length <= b;
  const limpio = (v) => v.trim().replace(/[\u0000-\u001f\u007f]/g, " ");
  const lista = (k, max) => {
    const v = d[k];
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) { falla(`"${k}" debe ser una lista.`); return []; }
    if (v.length > max) { falla(`"${k}" tiene demasiados registros (máximo ${max}).`); return v.slice(0, max); }
    return v;
  };
  const idOk = (x, usados, r) => {
    if (!obj(x)) { falla(`${r}: formato inválido.`); return false; }
    if (typeof x.id !== "string" || !RE_ID.test(x.id)) { falla(`${r}: identificador inválido.`); return false; }
    if (usados.has(x.id)) { falla(`${r}: identificador repetido (${x.id}).`); return false; }
    return true;
  };

  // Categorías: lista editable (nombres propios o predefinidos). Si no se envía, se usan las predefinidas.
  let cats = EDAD_BASE.slice();
  if (d.categorias !== undefined && d.categorias !== null) {
    if (!Array.isArray(d.categorias)) falla('"categorias" debe ser una lista.');
    else if (d.categorias.length < 1 || d.categorias.length > LIM.categorias) falla(`Debe haber entre 1 y ${LIM.categorias} categorías.`);
    else {
      const vistas = new Set(), lst = [];
      d.categorias.forEach((c, i) => {
        if (typeof c !== "string" || c.trim().length < 1 || c.trim().length > 24 || /[|\u0000-\u001f\u007f]/.test(c) || c.includes(" · ")) return falla(`Categoría ${i + 1}: el nombre debe tener entre 1 y 24 caracteres y no puede contener "|" ni " · ".`);
        const k = limpio(c);
        if (vistas.has(k.toLowerCase())) return falla(`Categoría repetida: ${k}.`);
        vistas.add(k.toLowerCase()); lst.push(k);
      });
      if (lst.length === d.categorias.length) cats = lst;
    }
  }
  out.categorias = cats;

  // La lista de equipos es obligatoria: así una petición vacía o ajena nunca vacía la liga.
  if (!Array.isArray(d.teams)) return { datos: out, errores: ['Falta la lista de equipos ("teams").'] };
  const equipos = new Set();
  lista("teams", LIM.equipos).forEach((t, i) => {
    const r = `Equipo ${i + 1}`;
    if (!idOk(t, equipos, r)) return;
    if (!txt(t.name, 1, 60)) return falla(`${r}: el nombre debe tener entre 1 y 60 caracteres.`);
    const edad = (t.edad === "35+" || t.edad === "Máster 35+") && !cats.includes(t.edad) ? "+30" : t.edad;
    if (!GEN.includes(t.gen)) return falla(`${r} (${limpio(t.name)}): género inválido.`);
    if (!cats.includes(edad)) return falla(`${r} (${limpio(t.name)}): categoría inválida.`);
    if (!CAT.includes(t.cat)) return falla(`${r} (${limpio(t.name)}): nivel inválido.`);
    const logo = t.logo === undefined || t.logo === null ? "" : t.logo;
    if (logo !== "" && !logoValido(logo)) return falla(`${r} (${limpio(t.name)}): el escudo no es una imagen válida (png, jpeg, webp o gif, máximo 200 KB).`);
    equipos.add(t.id);
    const eq = { id: t.id, name: limpio(t.name), gen: t.gen, edad, cat: t.cat };
    if (logo) eq.logo = logo;
    out.teams.push(eq);
  });

  // Nómina de jugadores por equipo
  const jugadores = new Map(); // id -> equipo
  const numeros = new Set(), nombres = new Set();
  lista("players", LIM.jugadores).forEach((j, i) => {
    const r = `Jugador ${i + 1}`;
    if (!idOk(j, jugadores, r)) return;
    if (!equipos.has(j.t)) return falla(`${r}: hace referencia a un equipo que no existe.`);
    if (!txt(j.nombre, 1, 60)) return falla(`${r}: el nombre debe tener entre 1 y 60 caracteres.`);
    if (!ent(j.num, 0, 99)) return falla(`${r} (${limpio(j.nombre)}): el número de camiseta debe ser un entero entre 0 y 99.`);
    const kn = j.t + "#" + j.num, kb = j.t + "|" + limpio(j.nombre).toLowerCase();
    if (numeros.has(kn)) return falla(`${r} (${limpio(j.nombre)}): el número ${j.num} está repetido en el equipo.`);
    if (nombres.has(kb)) return falla(`${r} (${limpio(j.nombre)}): el nombre está repetido en el equipo.`);
    numeros.add(kn); nombres.add(kb); jugadores.set(j.id, j.t);
    out.players.push({ id: j.id, t: j.t, nombre: limpio(j.nombre), num: j.num });
  });

  const par = (x, r) => {
    if (!equipos.has(x.a) || !equipos.has(x.b)) { falla(`${r}: hace referencia a un equipo que no existe.`); return false; }
    if (x.a === x.b) { falla(`${r}: los dos equipos son el mismo.`); return false; }
    return true;
  };
  const marcador = (sets, r) => {
    if (!Array.isArray(sets) || sets.length < 2 || sets.length > 5) { falla(`${r}: debe tener entre 2 y 5 sets.`); return false; }
    for (const s of sets) if (!Array.isArray(s) || s.length !== 2 || !ent(s[0], 0, 99) || !ent(s[1], 0, 99) || s[0] === s[1]) { falla(`${r}: puntaje de set inválido.`); return false; }
    if (!marcadorValido(sets)) { const [a, b] = setsGanados(sets); falla(`${r}: el marcador ${a}-${b} no es válido (2-0, 2-1, 3-0, 3-1 o 3-2).`); return false; }
    return true;
  };

  const mids = new Set();
  lista("matches", LIM.partidos).forEach((m, i) => {
    const r = `Resultado ${i + 1}`;
    if (!idOk(m, mids, r)) return;
    if (!ent(m.j, 1, 99)) return falla(`${r}: la jornada debe ser un entero entre 1 y 99.`);
    if (!par(m, r)) return;
    if (!marcador(m.sets, r)) return;
    mids.add(m.id);
    out.matches.push({ id: m.id, j: m.j, a: m.a, b: m.b, sets: m.sets.map((s) => [s[0], s[1]]) });
  });

  const sids = new Set();
  lista("stats", LIM.registros).forEach((s, i) => {
    const r = `Registro de jugador ${i + 1}`;
    if (!idOk(s, sids, r)) return;
    if (!ent(s.j, 1, 99)) return falla(`${r}: la jornada debe ser un entero entre 1 y 99.`);
    if (!txt(s.p, 1, 60)) return falla(`${r}: el nombre del jugador debe tener entre 1 y 60 caracteres.`);
    if (!equipos.has(s.t)) return falla(`${r}: hace referencia a un equipo que no existe.`);
    for (const k of ["pj", "st", "ac", "at"]) if (!ent(s[k], 0, 999)) return falla(`${r}: "${k}" debe ser un entero entre 0 y 999.`);
    let pid;
    if (s.pid !== undefined && s.pid !== null && s.pid !== "") {
      if (typeof s.pid !== "string" || !jugadores.has(s.pid)) return falla(`${r}: hace referencia a un jugador que no existe en la nómina.`);
      if (jugadores.get(s.pid) !== s.t) return falla(`${r}: el jugador no pertenece a ese equipo.`);
      pid = s.pid;
    }
    sids.add(s.id);
    const reg = { id: s.id, j: s.j, p: limpio(s.p), t: s.t, pj: s.pj, st: s.st, ac: s.ac, at: s.at };
    if (pid) reg.pid = pid;
    out.stats.push(reg);
  });

  const pids = new Set();
  lista("sched", LIM.programados).forEach((p, i) => {
    const r = `Partido programado ${i + 1}`;
    if (!idOk(p, pids, r)) return;
    const f = p.fecha;
    if (typeof f !== "string" || !RE_FECHA.test(f)) return falla(`${r}: la fecha debe tener el formato AAAA-MM-DD y existir.`);
    const fecha = new Date(f + "T00:00:00Z");
    if (!Number.isFinite(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== f) return falla(`${r}: la fecha debe tener el formato AAAA-MM-DD y existir.`);
    if (typeof p.hora !== "string" || !RE_HORA.test(p.hora)) return falla(`${r}: la hora debe tener el formato HH:MM.`);
    if (!txt(p.lugar, 1, 80)) return falla(`${r}: el lugar debe tener entre 1 y 80 caracteres.`);
    if (!par(p, r)) return;
    const jor = p.jor === undefined || p.jor === null ? 0 : p.jor;
    if (!ent(jor, 0, 99)) return falla(`${r}: la jornada debe ser un entero entre 0 y 99.`);
    pids.add(p.id);
    out.sched.push({ id: p.id, fecha: f, hora: p.hora, lugar: limpio(p.lugar), a: p.a, b: p.b, jor });
  });

  // Llaves de playoffs (una por división)
  const poIds = new Set(), poDivs = new Set();
  lista("playoffs", LIM.playoffs).forEach((p, i) => {
    const r = `Playoff ${i + 1}`;
    if (!idOk(p, poIds, r)) return;
    const partes = typeof p.div === "string" ? p.div.split(" · ") : [];
    if (partes.length !== 3 || !cats.includes(partes[0]) || !CAT.includes(partes[1]) || !GEN.includes(partes[2])) return falla(`${r}: la división no es válida.`);
    if (poDivs.has(p.div)) return falla(`${r}: ya existe una llave para esa división.`);
    if (p.size !== 4 && p.size !== 8) return falla(`${r}: la llave debe ser de 4 u 8 equipos.`);
    if (!Array.isArray(p.seeds) || p.seeds.length !== p.size) return falla(`${r}: debe tener ${p.size} cabezas de serie.`);
    const usados = new Set();
    for (const x of p.seeds) {
      if (x === null) continue;
      if (typeof x !== "string" || !equipos.has(x)) return falla(`${r}: una cabeza de serie hace referencia a un equipo que no existe.`);
      if (usados.has(x)) return falla(`${r}: un equipo aparece dos veces en la llave.`);
      usados.add(x);
    }
    const res = {}, rondas = RONDAS_PLAYOFF[p.size].length;
    const rj = p.res === undefined || p.res === null ? {} : p.res;
    if (!obj(rj)) return falla(`${r}: los resultados deben ser un objeto.`);
    for (const [k, x] of Object.entries(rj)) {
      const m = /^r([0-2])-m([0-3])$/.exec(k);
      if (!m || +m[1] >= rondas || +m[2] >= p.size / 2 ** (+m[1] + 1)) return falla(`${r}: cruce desconocido (${k}).`);
      if (!obj(x) || !equipos.has(x.a) || !equipos.has(x.b) || x.a === x.b) return falla(`${r}: el cruce ${k} tiene equipos inválidos.`);
      if (!marcador(x.sets, `${r}, cruce ${k}`)) return;
      res[k] = { a: x.a, b: x.b, sets: x.sets.map((s) => [s[0], s[1]]) };
    }
    poIds.add(p.id); poDivs.add(p.div);
    out.playoffs.push({ id: p.id, div: p.div, size: p.size, seeds: p.seeds.slice(), res });
  });

  if (d.liga !== undefined && d.liga !== null) {
    const L = d.liga;
    if (!obj(L)) falla('"liga" debe ser un objeto.');
    else if (!txt(L.nombre, 1, 80)) falla("Liga: el nombre debe tener entre 1 y 80 caracteres.");
    else if (L.eslogan !== undefined && L.eslogan !== null && (typeof L.eslogan !== "string" || L.eslogan.length > 120)) falla("Liga: el eslogan debe ser texto de hasta 120 caracteres.");
    else if (L.logo !== undefined && L.logo !== null && L.logo !== "" && !logoValido(L.logo)) falla("Liga: el escudo no es una imagen válida (png, jpeg, webp o gif, máximo 200 KB).");
    else {
      const P = L.panel;
      const panelBien = P === undefined || P === null || (obj(P) && typeof P.mostrar === "boolean"
        && (P.logo === undefined || P.logo === null || P.logo === "" || logoValido(P.logo))
        && (P.leyenda === undefined || P.leyenda === null || (typeof P.leyenda === "string" && P.leyenda.length <= 60)));
      if (!panelBien) falla("Liga: el panel del escudo no es válido (imagen png, jpeg, webp o gif de hasta 200 KB y leyenda de hasta 60 caracteres).");
      else {
        out.liga = { nombre: limpio(L.nombre), eslogan: limpio(L.eslogan || ""), logo: L.logo || "" };
        if (P !== undefined && P !== null) out.liga.panel = { mostrar: P.mostrar, logo: P.logo || "", leyenda: limpio(P.leyenda || "") };
      }
    }
  }
  return { datos: out, errores };
}
