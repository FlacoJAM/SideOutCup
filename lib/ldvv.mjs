// Lógica de la API /api/datos: lectura pública, guardado validado y puntos de
// restauración. No depende de Netlify: recibe el almacén y la clave como parámetros,
// así se puede probar con un almacén en memoria (ver tests/).
import { normalizar } from "./validacion.mjs";

const MAX_AUTO = 30;                 // respaldos automáticos que se conservan
const MAX_MANUAL = 50;               // manuales y "antes de restaurar" que se conservan
const MIN_AUTO_MS = 10 * 60 * 1000;  // como máximo un respaldo automático cada 10 minutos
const MAX_BYTES = 4_000_000;         // tamaño máximo de los datos, medido en bytes

const cab = { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const resp = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: cab });

const igual = (a, b) => {            // comparación sin atajos por longitud
  if (typeof a !== "string" || typeof b !== "string") return false;
  let r = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return r === 0;
};

// Vista pública: lista blanca. Un campo nuevo o desconocido nunca sale sin decisión expresa.
const PUB_TOP = ["schemaVersion", "categorias", "liga", "scoringRules", "rankingOrder", "clasificacion", "teams", "matches", "sched", "stats", "playoffs", "torneos"];
const PUB_EQUIPO = ["id", "name", "gen", "edad", "cat", "logo", "group"];
const PUB_STATS = ["id", "j", "p", "t", "pj", "st", "ac", "at"];            // sin pid
const PUB_LIGA = ["nombre", "eslogan", "logo", "panel"];
const elegir = (o, ks) => Object.fromEntries(ks.filter((k) => o && k in o).map((k) => [k, o[k]]));
export function proyeccionPublica(d) {
  const p = elegir(d, PUB_TOP);
  if (Array.isArray(d.teams)) p.teams = d.teams.map((t) => elegir(t, PUB_EQUIPO));
  if (Array.isArray(d.stats)) p.stats = d.stats.map((s) => elegir(s, PUB_STATS));
  if (d.liga && typeof d.liga === "object") p.liga = elegir(d.liga, PUB_LIGA);
  return p;
}

const resumen = (d) => ({
  equipos: (d.teams || []).length,
  partidos: (d.matches || []).length,
  programados: (d.sched || []).length,
  registros: (d.stats || []).length,
});

async function leerIndice(store) {
  const t = await store.get("respaldos-indice", { type: "text" });
  try { const a = t ? JSON.parse(t) : []; return Array.isArray(a) ? a : []; } catch { return []; }
}

async function crearRespaldo(store, texto, tipo, nombre = "") {
  let d;
  try { d = JSON.parse(texto); } catch { return null; }
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  await store.set("respaldo/" + id, texto);
  const todos = await leerIndice(store);
  todos.unshift({ id, fecha: new Date().toISOString(), tipo, nombre, ...resumen(d) });
  const mantener = [];
  let nAuto = 0, nMan = 0;
  for (const e of todos) {
    const dentro = e.tipo === "auto" ? ++nAuto <= MAX_AUTO : ++nMan <= MAX_MANUAL;
    if (dentro) mantener.push(e);
    else await store.delete("respaldo/" + e.id);
  }
  await store.set("respaldos-indice", JSON.stringify(mantener));
  return id;
}

export function crearManejador({ almacen, clave }) {
  const manejar = crearManejadorInterno({ almacen, clave });
  return async (req) => {
    try { return await manejar(req); }
    catch (e) {
      console.error("ldvv: error no controlado:", e && e.message);   // el detalle solo va al registro, nunca al cliente
      return new Response(JSON.stringify({ error: "El almacenamiento no está disponible. Intenta de nuevo en unos segundos." }), { status: 503, headers: { ...cab, "Retry-After": "5" } });
    }
  };
}

function crearManejadorInterno({ almacen, clave }) {
  return async (req) => {
    const store = almacen();
    const url = new URL(req.url);

    const esAdmin = () => { const k = clave(); return !!k && igual(req.headers.get("x-clave") || "", k); };
    const exigirAdmin = () => {
      const k = clave();
      if (!k) return resp({ error: "Falta configurar la variable LDVV_CLAVE en Netlify" }, 500);
      if (!igual(req.headers.get("x-clave") || "", k)) return resp({ error: "Clave incorrecta" }, 401);
      return null;
    };

    if (req.method === "GET") {
      if (url.searchParams.has("respaldos")) {
        const no = exigirAdmin();
        if (no) return no;
        return resp(await leerIndice(store));
      }
      const datos = await store.get("datos", { type: "text" });
      if (!datos) return new Response("{}", { headers: cab });
      if (esAdmin()) return new Response(datos, { headers: cab });
      // Vista pública: la nómina de jugadores (nombres y números) es solo para el administrador.
      try { return resp(proyeccionPublica(JSON.parse(datos))); }
      catch { return resp({ error: "Los datos guardados están dañados. El administrador debe restaurar un punto de restauración." }, 500); }
    }

    if (req.method === "POST") {
      const no = exigirAdmin();
      if (no) return no;
      const accion = url.searchParams.get("accion");

      if (accion === "respaldo") {
        const actual = await store.get("datos", { type: "text" });
        if (!actual) return resp({ error: "Todavía no hay datos para respaldar" }, 400);
        let nombre = "";
        try { nombre = String((await req.json()).nombre || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60); } catch { /* sin nombre */ }
        const id = await crearRespaldo(store, actual, "manual", nombre);
        return id ? resp({ ok: true, id }) : resp({ error: "Los datos actuales no se pudieron leer" }, 500);
      }

      if (accion === "restaurar") {
        const id = url.searchParams.get("id") || "";
        if (!/^[a-z0-9]+$/.test(id)) return resp({ error: "Punto de restauración inválido" }, 400);
        const texto = await store.get("respaldo/" + id, { type: "text" });
        if (!texto) return resp({ error: "No existe ese punto de restauración" }, 404);
        let d;
        try { d = JSON.parse(texto); } catch { return resp({ error: "El punto de restauración está dañado" }, 422); }
        const { datos, errores } = normalizar(d);
        if (errores.length) return resp({ error: "El punto de restauración no pasa la validación", detalles: errores.slice(0, 10) }, 422);
        const actual = await store.get("datos", { type: "text" });
        let revPrev = 0;
        if (actual) { try { const q = JSON.parse(actual).rev; if (Number.isInteger(q)) revPrev = q; } catch { /* sin rev */ } await crearRespaldo(store, actual, "previo"); }
        datos.rev = revPrev + 1;   // invalida las pestañas abiertas con la versión anterior
        await store.set("datos", JSON.stringify(datos));
        return resp({ ok: true, rev: datos.rev });
      }

      const cuerpo = await req.text();
      if (new TextEncoder().encode(cuerpo).length > MAX_BYTES) return resp({ error: "Datos demasiado grandes" }, 413);
      let d;
      try { d = JSON.parse(cuerpo); } catch { return resp({ error: "El contenido no es JSON válido" }, 400); }
      const actual = await store.get("datos", { type: "text" });
      let previo = null;
      try { previo = actual ? JSON.parse(actual) : null; } catch { /* datos previos dañados */ }
      const revActual = Number.isInteger(previo && previo.rev) ? previo.rev : 0;
      // Control de conflictos: si quien guarda indica la versión (rev) que cargó y ya cambió, no se pisa lo más nuevo.
      if (d && typeof d === "object" && Number.isInteger(d.rev) && revActual > 0 && d.rev !== revActual)
        return resp({ error: "Los datos cambiaron desde otra pestaña o equipo. Se recargará la versión más reciente.", rev: revActual }, 409);
      // Si quien guarda no envía la nómina, se conserva la que ya existe (nunca se borra por omisión).
      if (d && typeof d === "object" && !Array.isArray(d) && d.players === undefined && previo && Array.isArray(previo.players)) d.players = previo.players;
      const { datos, errores } = normalizar(d);
      if (errores.length) return resp({ error: "Datos inválidos: no se guardó nada", detalles: errores.slice(0, 10) }, 400);

      // Respaldo automático del estado anterior (como máximo uno cada 10 minutos)
      if (actual) {
        const ultimo = (await leerIndice(store)).find((e) => e.tipo === "auto");
        if (!ultimo || Date.now() - Date.parse(ultimo.fecha) > MIN_AUTO_MS) await crearRespaldo(store, actual, "auto");
      }
      datos.rev = revActual + 1;
      await store.set("datos", JSON.stringify(datos));
      return resp({ ok: true, rev: datos.rev });
    }

    return resp({ error: "Método no permitido" }, 405);
  };
}
