// Única función desplegable de la liga: /api/datos (almacén "ldvv", clave "datos").
// La lógica vive en lib/ldvv.mjs para poder probarla sin Netlify.
import { getStore } from "@netlify/blobs";
import { crearManejador } from "../../lib/ldvv.mjs";

export default crearManejador({
  almacen: () => getStore({ name: "ldvv", consistency: "strong" }),
  clave: () => Netlify.env.get("LDVV_CLAVE"),
});

export const config = { path: "/api/datos" };
