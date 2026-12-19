// Copia lib/validacion.mjs dentro de public/index.html (entre las marcas), para que la
// página y la función usen exactamente el mismo código.
//   node scripts/incrustar.mjs            -> actualiza el HTML
//   node scripts/incrustar.mjs --revisar  -> falla si el HTML está desactualizado
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const raiz = new URL("../", import.meta.url);
const INI = "/* >>> validacion (generado desde lib/validacion.mjs con npm run incrustar; no editar a mano) */";
const FIN = "/* <<< validacion */";

export const bloque = () => {
  const codigo = readFileSync(new URL("lib/validacion.mjs", raiz), "utf8")
    .replace(/^export /gm, "")
    .replace(/^\/\/.*\n/gm, "");
  return `${INI}\n${codigo.trim()}\n${FIN}`;
};

export const aplicar = (html) => {
  const a = html.indexOf(INI), b = html.indexOf(FIN);
  if (a < 0 || b < 0) throw new Error("Faltan las marcas de validación en public/index.html");
  return html.slice(0, a) + bloque() + html.slice(b + FIN.length);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ruta = new URL("public/index.html", raiz);
  const actual = readFileSync(ruta, "utf8"), nuevo = aplicar(actual);
  if (process.argv.includes("--revisar")) {
    if (nuevo !== actual) { console.error("public/index.html está desactualizado: ejecuta npm run incrustar"); process.exit(1); }
    console.log("public/index.html está al día");
  } else {
    writeFileSync(ruta, nuevo);
    console.log("Validación incrustada en public/index.html");
  }
}
