# Estado del proyecto (14-12-2026)

## Objetivo
Equipos por edad, categoría y género; tabla de posiciones; mejor sacador y mejor atacante por jornada.
La aplicación incluye además programación, fixture automático, playoffs, nómina, Excel y respaldos.

## Dónde quedamos
- Corregidos: fechas fuera de rango y seguridad del modo local (Host, Origin, JSON, tamaño, sin CORS).
- `npm test`: 57 de 57. `npm run test:local`: 7 de 7.
- Flujo de clave de administrador simulado en navegador con almacén en memoria.
- No probado: despliegue real en Netlify, Netlify Blobs, `iniciar-torneos.bat`, Docker.

## Siguiente paso
Desplegar (ver README), configurar `LDVV_CLAVE` y comprobar guardado, restauración y vista pública.
Después, seguir `docs/REVISION.md`.

## Decisiones pendientes del usuario
- ¿Los nombres de jugadores en estadísticas deben ser públicos (hay categorías Sub-12 a Sub-21)?
- ¿Se sigue usando el modo local?
- Nombre del proyecto en Docker y reporte: "Side Out Cup" o "L.D.V.V".
