// Validación y cálculos compartidos de la liga.
// Fuente única: la usa la función de Netlify y se incrusta en public/index.html
// (con `npm run incrustar`). No tiene dependencias.
export const GEN = ["Femenino", "Masculino", "Mixto"];
// Categorías predefinidas. La lista real es editable y viaja en los datos ("categorias").
export const EDAD_BASE = ["Libre", "+30", "+40", "Newcom", "Sub-12", "Sub-14", "Sub-16", "Sub-18", "Sub-21"];
export const CAT = ["Competitiva", "Recreativa", "Primera", "Segunda"];
export const SCHEMA_VERSION = 1;
const SCORING_RULES_DEFAULT = Object.freeze({ winClean: 3, winTieBreak: 2, lossTieBreak: 1, lossClean: 0 });
const SCORING_RULE_KEYS = Object.keys(SCORING_RULES_DEFAULT);
const DIVISION_KEY = (t) => `${t.edad} · ${t.cat} · ${t.gen}`;

const LIM = { categorias: 40, equipos: 300, jugadores: 5000, partidos: 5000, programados: 5000, registros: 10000, playoffs: 100, torneos: 50, logo: 200000 };
const RE_ID = /^[A-Za-z0-9_-]{1,40}$/;
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const RE_LOGO = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+\/]+={0,2}$/;

export const logoValido = (s) => typeof s === "string" && s.length <= LIM.logo && RE_LOGO.test(s);

// Reglas de clasificación (puntuación FIVB y orden) con valores por defecto.
export function normalizarReglasClasificacion(config = {}) {
  if (!config || typeof config !== "object" || Array.isArray(config)) return null;
  if (config.scoringRules !== undefined && (!config.scoringRules || typeof config.scoringRules !== "object" || Array.isArray(config.scoringRules))) return null;
  const scoringRules = { ...SCORING_RULES_DEFAULT, ...(config.scoringRules || {}) };
  if (SCORING_RULE_KEYS.some((k) => !Number.isInteger(scoringRules[k]) || scoringRules[k] < 0 || scoringRules[k] > 99)) return null;
  const rankingOrder = config.rankingOrder === undefined ? "wins" : config.rankingOrder;
  if (rankingOrder !== "wins" && rankingOrder !== "points") return null;
  return { ...config, scoringRules, rankingOrder };
}


// Tabla de posiciones de una división (puntos FIVB, cocientes de sets y de puntos).
export function calcularTabla(equipos, partidos, opciones = {}) {
  const reglas = normalizarReglasClasificacion(opciones) || { scoringRules: SCORING_RULES_DEFAULT, rankingOrder: "wins" };
  const primero = reglas.rankingOrder;
  const scoringRules = reglas.scoringRules;
  const listaPartidos = Array.isArray(partidos) ? partidos : [];
  const compararRatio = (af, ac, bf, bc) => {
    const qa = ac === 0 ? Infinity : af / ac;
    const qb = bc === 0 ? Infinity : bf / bc;
    if (qa !== qb) return qb > qa ? 1 : -1;
    if (ac === 0 && bc === 0 && af !== bf) return bf - af;
    return 0;
  };
  const construir = (equiposSub, partidosSub) => {
    const R = new Map();
    equiposSub.forEach((t) => R.set(t.id, { t, pj: 0, pg: 0, pp: 0, sf: 0, sc: 0, pf: 0, pc: 0, pts: 0 }));
    partidosSub.forEach((m) => {
      const A = R.get(m.a), B = R.get(m.b);
      if (!A || !B) return;
      let sa = 0, sb = 0, pa = 0, pb = 0;
      (m.sets || []).forEach((s) => { pa += s[0]; pb += s[1]; s[0] > s[1] ? sa++ : sb++; });
      A.pj++; B.pj++; A.sf += sa; A.sc += sb; B.sf += sb; B.sc += sa; A.pf += pa; A.pc += pb; B.pf += pb; B.pc += pa;
      const Awin = sa > sb, w = Awin ? A : B, l = Awin ? B : A; w.pg++; l.pp++;
      const puntoDecision = Math.abs(sa - sb) >= 2;
      w.pts += puntoDecision ? scoringRules.winClean : scoringRules.winTieBreak;
      l.pts += puntoDecision ? scoringRules.lossClean : scoringRules.lossTieBreak;
    });
    return R;
  };
  const comparar = (x, y) => {
    const wins = y.pg - x.pg, points = y.pts - x.pts;
    if (primero === "points" && points !== 0) return points;
    if (primero === "wins" && wins !== 0) return wins;
    if (primero === "points" && wins !== 0) return wins;
    if (primero === "wins" && points !== 0) return points;
    return compararRatio(x.sf, x.sc, y.sf, y.sc) || compararRatio(x.pf, x.pc, y.pf, y.pc);
  };
  const totales = construir(equipos, listaPartidos);
  return [...totales.values()].sort(comparar);
}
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


// Reparte equipos por bombos entre grupos con sorteo serpentín.
export function distribuirSerpentin(bombos, numeroGrupos) {
  if (!Number.isInteger(numeroGrupos) || numeroGrupos < 2 || numeroGrupos > 16) return { grupos: [], error: "Debe haber entre 2 y 16 grupos." };
  if (!Array.isArray(bombos) || !bombos.length || bombos.length > 16) return { grupos: [], error: "Debe haber entre 1 y 16 bombos." };
  const grupos = Array.from({ length: numeroGrupos }, (_, i) => ({ id: String.fromCharCode(65 + i), nombre: `Grupo ${String.fromCharCode(65 + i)}`, equipos: [] }));
  const vistos = new Set();
  for (let b = 0; b < bombos.length; b++) {
    const bombo = bombos[b];
    if (!Array.isArray(bombo) || !bombo.length || bombo.length > numeroGrupos) return { grupos: [], error: `El bombo ${b + 1} debe tener entre 1 y ${numeroGrupos} equipos.` };
    if (bombo.some((id) => typeof id !== "string" || !id || vistos.has(id))) return { grupos: [], error: "Cada equipo debe aparecer una sola vez en los bombos." };
    const recorrido = Array.from({ length: numeroGrupos }, (_, i) => i);
    if (b % 2) recorrido.reverse();
    bombo.forEach((id, i) => { grupos[recorrido[i]].equipos.push(id); vistos.add(id); });
  }
  if (grupos.some((g) => g.equipos.length < 2)) return { grupos: [], error: "La distribución deja un grupo con menos de dos equipos; reduce el número de grupos o redistribuye los bombos." };
  return { grupos, error: "" };
}

// Calendario todos contra todos dentro de cada grupo.
export function armarCalendarioGrupos(grupos) {
  if (!Array.isArray(grupos)) return { calendario: [], error: "Los grupos deben ser una lista." };
  const ids = new Set();
  const calendario = [];
  for (const g of grupos) {
    if (!g || typeof g.id !== "string" || !Array.isArray(g.equipos) || g.equipos.length < 2 || g.equipos.some((id) => typeof id !== "string" || !id || ids.has(id)))
      return { calendario: [], error: "Cada grupo debe tener al menos dos equipos y ningún equipo puede repetirse." };
    g.equipos.forEach((id) => ids.add(id));
    const rondas = todosContraTodos(g.equipos, false).map((r, i) => ({
      n: i + 1,
      partidos: [...r.partidos.map(([a, b]) => ({ a, b, bye: false })), ...(r.libre ? [{ a: r.libre, b: "BYE", bye: true }] : [])],
    }));
    calendario.push({ grupo: g.id, nombre: typeof g.nombre === "string" ? g.nombre : g.id, jornadas: rondas });
  }
  return { calendario, error: "" };
}

// Tablas independientes por grupo de un torneo, con sus clasificados.
export function calcularTablasGrupos(torneo, equipos, partidos, opciones = {}) {
  const listaEquipos = Array.isArray(equipos) ? equipos : [];
  const listaPartidos = Array.isArray(partidos) ? partidos : [];
  const gruposDefinidos = torneo && Array.isArray(torneo.grupos) && torneo.grupos.length > 0;
  const grupos = gruposDefinidos
    ? torneo.grupos
    : [{ id: "unico", nombre: "Grupo único", equipos: listaEquipos.map((e) => e.id) }];
  const porGrupo = Number.isInteger(opciones.clasificadosPorGrupo) && opciones.clasificadosPorGrupo > 0
    ? opciones.clasificadosPorGrupo
    : Number.isInteger(torneo && torneo.clasificadosPorGrupo) && torneo.clasificadosPorGrupo > 0
      ? torneo.clasificadosPorGrupo : 2;
  const reglas = {
    scoringRules: torneo && torneo.scoringRules || opciones.scoringRules,
    rankingOrder: torneo && torneo.rankingOrder || opciones.rankingOrder,
  };
  return grupos.map((g, i) => {
    const ids = Array.isArray(g && g.equipos) ? g.equipos : listaEquipos.map((e) => e.id);
    const idsGrupo = new Set(ids);
    const equiposGrupo = listaEquipos.filter((e) => idsGrupo.has(e.id));
    const partidosGrupo = listaPartidos.filter((m) => idsGrupo.has(m.a) && idsGrupo.has(m.b));
    const tabla = calcularTabla(equiposGrupo, partidosGrupo, reglas);
    const jugado = tabla.some((r) => r.pj > 0);
    const clasificados = Array.from({ length: porGrupo }, (_, n) => jugado ? tabla[n]?.t.id ?? null : null);
    return { id: g && g.id || `grupo-${i + 1}`, nombre: g && (g.nombre || g.id) || `Grupo ${i + 1}`, tabla, sinResultados: !jugado, clasificados };
  });
}

// Cruces de playoffs a partir de los clasificados de cada grupo.
export function generarCrucesPlayoffGrupos(clasificadosPorGrupo, opciones = {}) {
  const entrada = clasificadosPorGrupo && typeof clasificadosPorGrupo === "object" && !Array.isArray(clasificadosPorGrupo)
    ? clasificadosPorGrupo : {};
  const grupos = Object.keys(entrada).sort();
  const listas = grupos.map((g) => Array.isArray(entrada[g]) ? entrada[g].map((x) => typeof x === "string" ? x : x && typeof x.id === "string" ? x.id : null) : []);
  const maxClasificados = Math.max(0, ...listas.map((x) => x.length));
  const minimo = grupos.length > 1 ? grupos.length * Math.max(2, maxClasificados) : Math.max(2, maxClasificados);
  const sugerido = Math.max(2, 2 ** Math.ceil(Math.log2(Math.max(2, minimo))));
  const tamano = opciones.tamanoLlave === undefined ? sugerido : opciones.tamanoLlave;
  if (!Number.isInteger(tamano) || tamano < 2 || tamano > 32 || (tamano & (tamano - 1)) !== 0)
    return { tamano: null, rondas: [], error: "El tamaño de llave debe ser una potencia de dos entre 2 y 32." };
  const parejas = [];
  if (grupos.length <= 1) {
    const participantes = listas[0] || [];
    const seeds = Array.from({ length: tamano }, (_, i) => participantes[i] || null);
    let orden = [1, 2];
    while (orden.length < tamano) {
      const n = orden.length * 2;
      orden = orden.flatMap((s) => [s, n + 1 - s]);
    }
    for (let i = 0; i < tamano; i += 2) parejas.push({ a: seeds[orden[i] - 1], b: seeds[orden[i + 1] - 1] });
  } else {
    const puestos = [];
    const totalPairs = tamano / 2;
    for (let i = 0; i < totalPairs; i++) {
      const a = grupos[i % grupos.length], b = grupos[grupos.length - 1 - (i % grupos.length)];
      const ai = i % grupos.length, bi = grupos.length - 1 - (i % grupos.length);
      puestos.push([listas[ai][0] || null, listas[bi][1] || null]);
    }
    parejas.push(...puestos.map(([a, b]) => ({ a, b })));
  }
  const nombre = tamano === 2 ? "Final" : tamano === 4 ? "Semifinales" : tamano === 8 ? "Cuartos de final" : `Ronda de ${tamano}`;
  return { tamano, rondas: [{ n: 1, nombre, partidos: parejas.map((p, i) => ({ key: `r0-m${i}`, ...p })) }], error: "" };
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

// Indica si una llave aún permite cambiar sus cabezas de serie.
export function puedeCambiarSemillas(playoff, nuevas) {
  const anteriores = playoff && Array.isArray(playoff.seeds) ? playoff.seeds : [];
  const iguales = Array.isArray(nuevas) && anteriores.length === nuevas.length && anteriores.every((x, i) => x === nuevas[i]);
  const iniciado = !!(playoff && playoff.res && Object.keys(playoff.res).length);
  return !iniciado || iguales;
}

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
  const schemaVersion = Number.isInteger(d.schemaVersion) && d.schemaVersion >= 1 ? d.schemaVersion : SCHEMA_VERSION;
  const out = { ...d, schemaVersion, categorias: EDAD_BASE.slice(), teams: [], players: [], matches: [], stats: [], sched: [], playoffs: [], torneos: [], clasificacion: {} };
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
  // Compatibilidad con datos antiguos: inferir categorías solo cuando falta la lista
  // o conserva el catálogo predefinido anterior. Una lista personalizada explícita
  // es autoritativa para respetar eliminaciones hechas por el administrador.
  const categoriasAntiguas = d.categorias === undefined || d.categorias === null
    || (Array.isArray(d.categorias) && d.categorias.every((c) => EDAD_BASE.includes(c)));
  if (categoriasAntiguas) {
    const vistas = new Set(cats.map((c) => c.toLowerCase()));
    if (Array.isArray(d.teams)) for (const t of d.teams.slice(0, LIM.equipos)) {
      const c = t && (t.edad === "35+" || t.edad === "Máster 35+") ? "+30" : t && t.edad;
      if (typeof c !== "string" || c.trim().length < 1 || c.trim().length > 24 || /[|\u0000-\u001f\u007f]/.test(c) || c.includes(" · ")) continue;
      const k = limpio(c), clave = k.toLowerCase();
      if (!vistas.has(clave) && cats.length < LIM.categorias) { vistas.add(clave); cats.push(k); }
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
    const eq = { ...t, id: t.id, name: limpio(t.name), gen: t.gen, edad, cat: t.cat };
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
    out.players.push({ ...j, id: j.id, t: j.t, nombre: limpio(j.nombre), num: j.num });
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
    out.matches.push({ ...m, id: m.id, j: m.j, a: m.a, b: m.b, sets: m.sets.map((s) => [s[0], s[1]]) });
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
    const reg = { ...s, id: s.id, j: s.j, p: limpio(s.p), t: s.t, pj: s.pj, st: s.st, ac: s.ac, at: s.at };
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
    out.sched.push({ ...p, id: p.id, fecha: f, hora: p.hora, lugar: limpio(p.lugar), a: p.a, b: p.b, jor });
  });

  // Reglas de clasificación configurables por división o, para el torneo actual, por selección en UI.
  if (d.clasificacion !== undefined && !obj(d.clasificacion)) falla('"clasificacion" debe ser un objeto por división.');
  const clasificacion = {};
  for (const [division, config] of Object.entries(obj(d.clasificacion) ? d.clasificacion : {})) {
    const limpias = normalizarReglasClasificacion(config);
    if (!division.trim() || !limpias) falla(`Configuración de clasificación inválida para "${division}".`);
    else clasificacion[division] = limpias;
  }
  out.clasificacion = clasificacion;
  const reglasRaiz = normalizarReglasClasificacion({
    scoringRules: d.scoringRules ?? SCORING_RULES_DEFAULT,
    rankingOrder: d.rankingOrder ?? "wins",
  });
  if (!reglasRaiz) falla("Las reglas de clasificación globales son inválidas.");
  else { out.scoringRules = reglasRaiz.scoringRules; out.rankingOrder = reglasRaiz.rankingOrder; }

  // Torneos de grupos. Los bombos conservan el sorteo y los grupos la distribución resultante.
  const torneoIds = new Set();
  lista("torneos", LIM.torneos).forEach((t, i) => {
    const r = `Torneo ${i + 1}`;
    if (!idOk(t, torneoIds, r)) return;
    if (!txt(t.nombre, 1, 80)) return falla(`${r}: el nombre debe tener entre 1 y 80 caracteres.`);
    if (!Array.isArray(t.bombos) || t.bombos.length < 1 || t.bombos.length > 16) return falla(`${r}: debe tener entre 1 y 16 bombos.`);
    if (!Array.isArray(t.grupos) || t.grupos.length < 2 || t.grupos.length > 16) return falla(`${r}: debe tener entre 2 y 16 grupos.`);
    const equiposBombo = new Set();
    let bombosValidos = true;
    const bombos = t.bombos.map((b, bi) => {
      if (!Array.isArray(b) || b.length < 1 || b.length > t.grupos.length) { falla(`${r}: el bombo ${bi + 1} debe tener entre 1 y ${t.grupos.length} equipos.`); bombosValidos = false; return []; }
      const copia = [];
      for (const id of b) {
        if (typeof id !== "string" || !equipos.has(id) || equiposBombo.has(id)) { falla(`${r}: los bombos contienen un equipo inexistente o repetido.`); bombosValidos = false; continue; }
        equiposBombo.add(id); copia.push(id);
      }
      return copia;
    });
    const equiposGrupo = new Set(), grupoIds = new Set(), nombresGrupo = new Set();
    let gruposValidos = true;
    const grupos = t.grupos.map((g, gi) => {
      if (!obj(g) || typeof g.id !== "string" || !RE_ID.test(g.id) || grupoIds.has(g.id)) { falla(`${r}: el grupo ${gi + 1} tiene identificador inválido o repetido.`); gruposValidos = false; return null; }
      grupoIds.add(g.id);
      if (!txt(g.nombre, 1, 24) || nombresGrupo.has(g.nombre.trim().toLowerCase())) { falla(`${r}: el nombre del grupo ${gi + 1} es inválido o está repetido.`); gruposValidos = false; return null; }
      nombresGrupo.add(g.nombre.trim().toLowerCase());
      if (!Array.isArray(g.equipos) || g.equipos.length < 2 || g.equipos.length > equipos.size) { falla(`${r}: ${g.nombre} debe tener al menos dos equipos.`); gruposValidos = false; return null; }
      const listaEquipos = [];
      for (const id of g.equipos) {
        if (typeof id !== "string" || !equipos.has(id) || equiposGrupo.has(id)) { falla(`${r}: los grupos contienen un equipo inexistente o repetido.`); gruposValidos = false; continue; }
        equiposGrupo.add(id); listaEquipos.push(id);
      }
      return { ...g, id: g.id, nombre: limpio(g.nombre), equipos: listaEquipos };
    }).filter(Boolean);
    if (bombosValidos && gruposValidos && (equiposBombo.size !== equiposGrupo.size || [...equiposBombo].some((id) => !equiposGrupo.has(id)))) {
      falla(`${r}: bombos y grupos deben contener exactamente los mismos equipos.`);
      gruposValidos = false;
    }
    if (typeof t.division !== "string" || !t.division.trim() || [...equiposGrupo].some((id) => {
      const e = d.teams.find((x) => x && x.id === id);
      return !e || DIVISION_KEY(e) !== t.division;
    })) { falla(`${r}: la división debe coincidir con todos los equipos del torneo.`); gruposValidos = false; }
    const divisionRules = clasificacion[t.division] || {};
    const tournamentRules = normalizarReglasClasificacion({
      scoringRules: t.scoringRules ?? divisionRules.scoringRules ?? reglasRaiz?.scoringRules ?? SCORING_RULES_DEFAULT,
      rankingOrder: t.rankingOrder ?? divisionRules.rankingOrder ?? reglasRaiz?.rankingOrder ?? "wins",
    });
    if (!tournamentRules) falla(`${r}: las reglas de puntuación u orden de clasificación son inválidas.`);
    if (bombosValidos && gruposValidos && tournamentRules) out.torneos.push({ ...t, ...tournamentRules, id: t.id, nombre: limpio(t.nombre), division: limpio(t.division), bombos, grupos });
    torneoIds.add(t.id);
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
    let resultadosValidos = true;
    for (const [k, x] of Object.entries(rj)) {
      const m = /^r([0-2])-m([0-3])$/.exec(k);
      if (!m || +m[1] >= rondas || +m[2] >= p.size / 2 ** (+m[1] + 1)) { falla(`${r}: cruce desconocido (${k}); se conserva el torneo sin modificar.`); resultadosValidos = false; continue; }
      if (!obj(x) || !equipos.has(x.a) || !equipos.has(x.b) || x.a === x.b) { falla(`${r}: el cruce ${k} tiene equipos inválidos.`); resultadosValidos = false; continue; }
      if (!marcador(x.sets, `${r}, cruce ${k}`)) { resultadosValidos = false; continue; }
      res[k] = { ...x, a: x.a, b: x.b, sets: x.sets.map((s) => [s[0], s[1]]) };
    }
    const llaveActual = armarLlave(p.size, p.seeds, res);
    const matchesActuales = new Map(llaveActual.rondas.flat().map((m) => [m.key, m]));
    const crucesCoinciden = resultadosValidos && Object.entries(res).every(([k, x]) => {
      const m = matchesActuales.get(k);
      return m && m.a === x.a && m.b === x.b;
    });
    if (!crucesCoinciden || Object.keys(res).length !== Object.keys(rj).length) {
      falla(`${r}: hay resultados que no coinciden con los cruces o la siembra guardados; no se descartaron.`);
      poIds.add(p.id); poDivs.add(p.div); out.playoffs.push(p); return;
    }
    poIds.add(p.id); poDivs.add(p.div);
    out.playoffs.push({ ...p, id: p.id, div: p.div, size: p.size, seeds: p.seeds.slice(), res });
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
        out.liga = { ...L, nombre: limpio(L.nombre), eslogan: limpio(L.eslogan || ""), logo: L.logo || "" };
        if (P !== undefined && P !== null) out.liga.panel = { mostrar: P.mostrar, logo: P.logo || "", leyenda: limpio(P.leyenda || "") };
      }
    }
  }
  // Campos de torneo (group, tid, gid, sid, auto): tipo correcto y referencias existentes; si no, se descartan (nunca bloquean el guardado).
  const mapaTorneos = new Map(out.torneos.map((x) => [x.id, new Set(x.grupos.map((g) => g.id))]));
  const idsProgramados = new Set(out.sched.map((x) => x.id));
  const limpiarCamposTorneo = (r) => {
    if (!(typeof r.tid === "string" && mapaTorneos.has(r.tid))) { delete r.tid; delete r.gid; }
    else if (!(typeof r.gid === "string" && mapaTorneos.get(r.tid).has(r.gid))) delete r.gid;
  };
  for (const t of out.teams) if ("group" in t) { const g = typeof t.group === "string" ? t.group.trim().slice(0, 24) : ""; if (g) t.group = g; else delete t.group; }
  for (const s of out.sched) limpiarCamposTorneo(s);
  for (const m of out.matches) { limpiarCamposTorneo(m); if ("sid" in m && !(typeof m.sid === "string" && idsProgramados.has(m.sid))) delete m.sid; }
  for (const p of out.playoffs) if ("auto" in p && typeof p.auto !== "boolean") delete p.auto;
  return { datos: out, errores };
}
