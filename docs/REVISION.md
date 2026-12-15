# Revisión del ZIP (14-12-2026)

## Corregido (con pruebas)
- Fechas fuera de rango.
- Modo local: escritura desde otros sitios, CORS, tamaño y rutas con consulta.
- Pendiente menor: el servidor local no usa la validación compartida.

## Detectado leyendo el código (sin reproducir)
| Prioridad | Hallazgo | Arreglo sugerido |
|---|---|---|
| Alta | Cada guardado envía todos los datos: dos administradores o pestañas pueden pisarse cambios | Versión o ETag y respuesta 409 |
| Media | Si falla la red al guardar, el cambio queda solo en el navegador y una recarga con el servidor disponible lo reemplaza | Marcar cambios pendientes y avisar antes de reemplazar |
| Media | La clave se guarda en `localStorage`; no hay límite de intentos | Sesión con cookie `HttpOnly` y límite de intentos |
| Media | Los nombres en `stats` son visibles en la respuesta pública | Decisión del usuario |
| Baja | ExcelJS desde CDN sin `integrity` | Añadir SRI o servirlo localmente |
| Baja | CSP permite `unsafe-inline` | Mover scripts a archivos o usar hashes |
| Baja | Las pruebas de la página son estáticas | Pruebas de navegador (Playwright) |

## Lo que funciona bien
- Validación en guardado y restauración.
- La nómina y `pid` se ocultan al público (con prueba).
- Respaldo del estado previo antes de restaurar.
- Validación compartida, con prueba de sincronía.
