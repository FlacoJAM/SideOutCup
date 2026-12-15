// Lógica de la API /api/datos: lectura pública, guardado validado y puntos de
// restauración. No depende de Netlify: recibe el almacén y la clave como parámetros,
// así se puede probar con un almacén en memoria (ver tests/).
import { normalizar } from "./validacion.mjs";

const MAX_AUTO = 30;                 // respaldos automáticos que se conservan
const MAX_MANUAL = 50;               // manuales y "antes de restaurar" que se conservan
const MIN_AUTO_MS = 10 * 60 * 1000;  // como máximo un respaldo automático cada 10 minutos
const MAX_BYTES = 4_000_000;         // tamaño máximo de los datos, medido en bytes

const cab = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const resp = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: cab });

const igual = (a, b) => {            // comparación sin atajos por longitud
  if (typeof a !== "string" || typeof b !== "string") return false;
  let r = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return r === 0;
};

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
      try {
        const d = JSON.parse(datos);
        delete d.players;
        if (Array.isArray(d.stats)) d.stats = d.stats.map(({ pid, ...resto }) => resto);
        return resp(d);
      } catch { return new Response(datos, { headers: cab }); }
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
        if (actual) await crearRespaldo(store, actual, "previo");
        await store.set("datos", JSON.stringify(datos));
        return resp({ ok: true });
      }

      const cuerpo = await req.text();
      if (new TextEncoder().encode(cuerpo).length > MAX_BYTES) return resp({ error: "Datos demasiado grandes" }, 413);
      let d;
      try { d = JSON.parse(cuerpo); } catch { return resp({ error: "El contenido no es JSON válido" }, 400); }
      const actual = await store.get("datos", { type: "text" });
      // Si quien guarda no envía la nómina, se conserva la que ya existe (nunca se borra por omisión).
      if (d && typeof d === "object" && !Array.isArray(d) && d.players === undefined && actual) {
        try { const previo = JSON.parse(actual); if (Array.isArray(previo.players)) d.players = previo.players; } catch { /* sin nómina previa */ }
      }
      const { datos, errores } = normalizar(d);
      if (errores.length) return resp({ error: "Datos inválidos: no se guardó nada", detalles: errores.slice(0, 10) }, 400);

      // Respaldo automático del estado anterior (como máximo uno cada 10 minutos)
      if (actual) {
        const ultimo = (await leerIndice(store)).find((e) => e.tipo === "auto");
        if (!ultimo || Date.now() - Date.parse(ultimo.fecha) > MIN_AUTO_MS) await crearRespaldo(store, actual, "auto");
      }
      await store.set("datos", JSON.stringify(datos));
      return resp({ ok: true });
    }

    return resp({ error: "Método no permitido" }, 405);
  };
}
