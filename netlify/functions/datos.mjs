// Única función desplegable de la liga: /api/datos (almacén "ldvv", clave "datos").
// La lógica vive en lib/ldvv.mjs para poder probarla sin Netlify.
import { getStore } from "@netlify/blobs";
import { crearManejador } from "../../lib/ldvv.mjs";

export default crearManejador({
  almacen: () => getStore({ name: "ldvv", consistency: "strong" }),
  clave: () => { const k = Netlify.env.get("LDVV_CLAVE"); return k && k.length >= 16 ? k : undefined; },   // una clave corta se trata como "no configurada"
});

// Tope por IP (mitiga fuerza bruta y abuso). Va aquí y no en netlify.toml: Netlify no admite límites de funciones en el .toml.
export const config = { path: "/api/datos", rateLimit: { windowLimit: 300, windowSize: 60, aggregateBy: ["ip", "domain"] } };
