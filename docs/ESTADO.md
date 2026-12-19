# Estado del proyecto (17-12-2026)

## Objetivo
Equipos por edad, categoría y género; tabla de posiciones; mejor sacador y mejor atacante por jornada.
La aplicación incluye además programación, fixture automático, playoffs, nómina, torneos con fase de grupos, Excel y respaldos.
Nombre del proyecto: **Side Out Cup · Sistema para crear tus Torneos**.

## Dónde quedamos
- Torneos de grupos integrados: sus partidos se crean en Programación, los resultados se cargan desde Programación o Resultados y alimentan las tablas por grupo y la llave de Playoffs. Descarga de fixture en Excel o CSV.
- Tarjetas de Mejor sacador y Mejor atacante con marco dorado.
- Integridad: un torneo por división; eliminar un equipo de un torneo elimina el torneo; no se cambia la división de un equipo en un torneo; `group` no textual y fórmulas en CSV controlados.
- `lib/validacion.mjs` incluye ahora clasificación, grupos y torneos (antes solo estaban en la copia de la página); `npm run incrustar` reproduce la página sin cambios.
- Marca: Side Out Cup en título, encabezado, README, AGENTS, servidor local y paquete. Se conservan los identificadores técnicos `ldvv` (almacén de Netlify Blobs, `lib/ldvv.mjs`, `LDVV_CLAVE`, claves `ldvv_*` del navegador).
- `npm test`: 69 de 69. `npm run test:local`: 7 de 7.
- No probado: despliegue real en Netlify, Netlify Blobs con los campos nuevos, `iniciar-torneos.bat`, Docker.

- Auditoría de seguridad (ver `docs/AUDITORIA.md`): vista pública con lista blanca, cola de envíos y control de versión `rev` (409), 503 ante fallos de Blobs, saneo de `tid/gid/sid/group/auto`, tope de peticiones y clave mínima de 16 caracteres, pruebas antes de desplegar y CI. `npm test`: 76 de 76.
- Pendiente de la auditoría: desempate directo (#7), respaldos sin índice compartido (#8), nombres públicos de menores (#9), CSP por hash y SRI (#10), llave de 4 con 3 grupos (#11), tamaño de escudos (#12).

- Refinamiento visual (17-12-2026): tema oscuro con el fondo original idéntico (verificado píxel a píxel en 4 pestañas); tema claro con la misma ilustración adaptada por CSS y paleta gris frío / blanco humo / azul marino; hover, teclado y táctil en celeste sin cambiar tamaños; tarjetas doradas intactas. `npm test`: 84 de 84.

- Ajuste de las tarjetas «Mejor sacador / Mejor atacante» (19-12-2026): ~14 % más anchas en escritorio (476 → 542 px a 1280 px; el ensanche crece hasta 66 px por lado desde 1000 px de ancho), ranking con columnas fijas y nombre que se ajusta, sin barras de desplazamiento internas (medido en 8 anchos × 2 temas × datos normales y con nombres largos: 0 desbordes; antes 12 de 16) y una sola columna bajo 820 px. Cambios: clase `ranking` en la tabla de `viewEs` y reglas `.leader` en el CSS; marco dorado y temas intactos. `npm test`: 85 de 85.

## Siguiente paso
Desplegar (ver README), comprobar con la clave de administrador: crear un torneo de grupos, cargar un resultado, ver posiciones y llave, descargar el fixture, guardar y restaurar. Después, seguir `docs/REVISION.md`.

## Decisiones pendientes del usuario
- ¿Los nombres de jugadores en estadísticas deben ser públicos (hay categorías Sub-12 a Sub-21)?
- ¿Se sigue usando el modo local?
- ¿Se renombran los identificadores técnicos `ldvv`? Exige migrar el almacén de Blobs (si no, se pierde el acceso a los datos guardados) y actualizar `tests/pagina.test.mjs` (clave `ldvv_tema`).
