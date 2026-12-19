# Auditoría de seguridad e integridad · Side Out Cup (17-12-2026)

Base: repositorio `SideOutCup-main` + `public/index.html` actual. Método: lectura de código, pruebas contra la API real con almacén en memoria,
navegador simulado (jsdom) sobre el HTML real, `npm audit` y documentación de Netlify. **Estado tras los parches de este paquete: `npm test` 76/76, `npm run test:local` OK.**

## Hallazgos y estado

| # | Prioridad | Archivo | Riesgo (reproducido) | Solución | Estado |
|---|---|---|---|---|---|
| 1 | **Crítica** | `lib/ldvv.mjs` | La vista pública solo quitaba `players` y `pid`: campos desconocidos (`email`, `telefono`, `contacto`, claves de nivel superior) salían a cualquiera, porque `normalizar` conserva campos extra. Con el almacén dañado, el GET público devolvía el texto crudo (incluida la nómina). | Lista blanca `proyeccionPublica()`; dato dañado → 500 sin texto. | **Aplicado + prueba** |
| 2 | **Crítica** | `public/index.html`, `lib/ldvv.mjs` | Pérdida de datos por orden de llegada: cada `save()` lanzaba un POST sin esperar al anterior y no había control de versión (dos pestañas/equipos se pisaban). | Cola de envíos (un POST a la vez, se coalesce al último estado) + versión `rev` (409 si cambió). | **Aplicado + pruebas** |
| 3 | Alta | `netlify/functions/datos.mjs` | Sin tope de peticiones (fuerza bruta de `x-clave`) y sin largo mínimo de clave (aceptaba 1 carácter). | `rateLimit` 300/min por IP (solo puede ir en el código de la función) y clave < 16 = "no configurada". | **Aplicado** (probar en Netlify) |
| 4 | Alta | `lib/ldvv.mjs` | Un fallo de Blobs lanzaba una excepción sin controlar. | 503 JSON con `Retry-After` y sin detalles internos; `nosniff` en la API. | **Aplicado + prueba** |
| 5 | Alta | `lib/validacion.mjs` | `tid`/`gid`/`sid`/`group`/`auto` aceptaban cualquier tipo y referencias huérfanas (`group:{x:1}` rompía Posiciones antes del arreglo de la UI). | Saneo al normalizar: se conserva lo válido y se descarta lo demás, sin bloquear el guardado. | **Aplicado + prueba** |
| 6 | Alta | `netlify.toml`, CI | Netlify desplegaba aunque fallaran las pruebas. | `command = "npm test"` + `NODE_VERSION = 20` + HSTS + `.github/workflows/ci.yml`. | **Aplicado** |
| 7 | Alta | `lib/validacion.mjs` (`calcularTabla`), `public/index.html` | El pie de Posiciones promete «enfrentamiento directo», pero no existe: con dos equipos empatados en puntos, victorias y cocientes de sets y puntos, el que ganó el partido directo quedó debajo (reproducido: `c` sobre `d`). | O implementar la mini-tabla o quitar la frase (ver abajo). | **Pendiente (decisión)** |
| 8 | Alta | `lib/ldvv.mjs` | Respaldos: el índice `respaldos-indice` se lee-modifica-escribe sin bloqueo; 5 respaldos simultáneos dejaron 1 entrada en el índice y 5 blobs (huérfanos). | Derivar la lista de `store.list()` + metadatos por blob (ver abajo). | **Pendiente** (probar en deploy preview) |
| 9 | Alta | `lib/ldvv.mjs`, `public/index.html` | **Nombres de jugadores públicos:** `stats[].p` se publica a propósito (lo fija un test), pero hay categorías Sub-12 a Sub-21. | Decisión del usuario; recomendado: iniciales (p. ej. «Ana P.») en la vista pública para menores. | **Pendiente (decisión)** |
| 10 | Media | `public/index.html`, `netlify.toml` | CSP con `script-src 'unsafe-inline'` y ExcelJS sin SRI. La clave de administrador está en `localStorage` (`ldvv_clave`): un XSS la robaría. No se encontró XSS explotable (carga `"><img onerror>` en todos los campos y 7 pestañas: 0 elementos inyectados), pero la defensa en profundidad es débil. | Hashes SHA-256 de los 2 scripts en la CSP, SRI en ExcelJS, y «Recordar clave en este equipo» opcional (`sessionStorage` por defecto). | **Pendiente** |
| 11 | Media | `public/index.html` (`seedsDesdeGrupos`) | Llave de 4 con 3 grupos: la 1.ª ronda cruza A1 con A2 (reproducido). | Ordenar por calidad y evitar mismo grupo (ver abajo) o exigir llave de 8. | **Pendiente** |
| 12 | Media | `lib/ldvv.mjs`, `public/index.html` | Tope de 4 MB vs. escudos de 200 KB: 300 equipos/5.000 partidos/10.000 registros ocupan 2,55 MB (64 %), pero 20 escudos máximos suman 6,6 MB y el guardado fallaría (Netlify además limita a 6 MB la carga de funciones). | Reducir el escudo a ≤ 60 KB o avisar en pantalla al pasar de 3 MB. | **Pendiente** |
| 13 | Baja | `public/index.html` | Rendimiento a volumen máximo (jsdom, relativo): Mejores jugadores 271 ms con 10.000 registros; Programación 99 ms; Resultados 68 ms; Posiciones 6 ms; `normalizar` 90–110 ms. `matchDe`/`grupoDe` 17 ms medidos (peor caso ≈ 25 M comparaciones). | Memoizar el agregado de `viewEs`; indexar `matchDe` por `sid` solo si crece. | Opcional |
| 14 | Baja | `local/servidor.py` | Modo local: acepta cualquier objeto con `teams` y no envía cabeceras de seguridad (escucha solo en 127.0.0.1, valida Host y Origin). | Aceptable para uso local. | Aceptado |

**Verificado sin hallazgos:** `npm audit` 0 vulnerabilidades; comparación de clave sin cortocircuito; `__proto__` en el JSON no contamina; `?respaldos` y `restaurar` exigen clave y validan el id; `ask()` y los diálogos usan `textContent`; `esc()` cubre todas las interpolaciones revisadas (13 candidatas), no hay atributos con comilla simple, `logoValido` solo admite base64 de png/jpeg/webp/gif; sincronía `lib` ↔ página (prueba de identidad + `incrustar` sin cambios); claves `voley_gestor_v1`, `ldvv_clave`, `ldvv_tema` intactas; `localStorage` vacío, roto o bloqueado no impide arrancar.

**No verificable con los archivos disponibles:** comportamiento real de Netlify (`rateLimit`, Blobs bajo concurrencia real, `consistency: "strong"` en producción) y la aplicación de la CSP en un navegador real. Los límites de funciones se tomaron de la documentación de Netlify (en código, todos los planes; `windowSize` máx. 180 s).

## Parches pendientes (código)

**#7 Enfrentamiento directo (mini-tabla).** Tras ordenar por los 4 criterios, para cada grupo de equipos empatados en todos: `calcularTabla` solo con los partidos entre ellos, y reordenar ese bloque por (puntos, cociente de sets, cociente de puntos). Mientras no exista, cambiar el texto del pie de Posiciones a «Desempate: victorias o puntos configurados y cocientes de sets y de puntos.». Prueba: la búsqueda aleatoria de la auditoría (equipos empatados cuyo partido directo lo ganó el de abajo) debe dar `null`.

**#8 Respaldos sin índice compartido.** Guardar cada respaldo con metadatos y listar así:
```js
await store.set("respaldo/" + id, texto, { metadata: { tipo, nombre, fecha, ...resumen(d) } });
const { blobs } = await store.list({ prefix: "respaldo/" });
const lista = (await Promise.all(blobs.map(async (b) => ({ id: b.key.slice(9), ...(await store.getMetadata(b.key))?.metadata }))))
  .sort((a, b) => b.fecha.localeCompare(a.fecha));
```
Mantener la lectura del índice antiguo para respaldos previos. Probar en un *deploy preview* con 5 POST simultáneos.

**#10 CSP por hash y SRI.** `scripts/csp.mjs`: calcular `sha256` de cada `<script>` en línea y escribirlo en `netlify.toml` (`script-src 'self' 'sha256-…' 'sha256-…' https://cdnjs.cloudflare.com`, sin `'unsafe-inline'`); añadir una prueba que falle si los hashes no coinciden. SRI: `curl -s https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js | openssl dgst -sha384 -binary | openssl base64 -A` y agregar `integrity="sha384-…" crossorigin="anonymous"` (el paquete npm 4.4.0 da `sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz`; confirmar contra cdnjs). Verificar en el navegador que la consola no muestre violaciones de CSP.

**#11 Llave de 4 con 3 grupos.** En `seedsDesdeGrupos`, tomar los ganadores de grupo y completar con los mejores segundos (ordenados por puntos y cocientes entre grupos), y si en un par `(0,3)` o `(1,2)` hay equipos del mismo grupo, intercambiar semillas contiguas. Prueba: 3 grupos de 2 → ningún cruce de 1.ª ronda es intragrupo.

## Lista de verificación

**Antes de desplegar**
1. `npm ci && npm test && npm run test:local` en limpio (76/76).
2. En Netlify: `LDVV_CLAVE` con ≥ 16 caracteres, secreta, disponible para *Functions* (si es más corta, el guardado quedará bloqueado).
3. Descargar «Copia de datos (JSON)» y crear un punto de restauración manual.
4. Usar un *deploy preview*; revisar en el registro de Netlify que la función `datos` muestre el `rateLimit`.
5. Confirmar que `public/index.html` y `lib/validacion.mjs` están sincronizados (`npm run incrustar` sin cambios).

**Después de desplegar**
1. `GET /api/datos` sin clave: no aparecen `players`, `pid` ni campos fuera de la lista blanca; cabeceras `Cache-Control: no-store` y `X-Content-Type-Options: nosniff`.
2. `GET /api/datos?respaldos` sin clave → 401; con clave → lista.
3. Con la clave: crear un torneo de grupos, cargar un resultado, ver Posiciones y llave, descargar el fixture.
4. Abrir dos pestañas de administrador, guardar en una y luego en la otra: la segunda debe mostrar el aviso de cambio (409) y recargar.
5. Crear y restaurar un punto de restauración; comprobar que el contador de versión sube y la otra pestaña se actualiza.
6. Consola del navegador sin errores ni violaciones de CSP; vista `?modo=publico` solo lectura.
7. Dentro de la primera semana: revisar el registro de la función por 429/503 inesperados (si un recinto con una sola IP supera 300 peticiones por minuto, subir `windowLimit`).
