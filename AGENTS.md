# Guía para agentes de IA

Proyecto: **Side Out Cup · Sistema para crear tus Torneos** (gestor de torneos de voleibol).
Leer en este orden: este archivo, `docs/ESTADO.md`, `docs/REVISION.md`, `docs/CONTEXTO.md` (arquitectura y datos), `README.md`.

## Usuario
- Responder en español, con explicaciones breves y precisas.

## Mapa
| Ruta | Función |
|---|---|
| `public/index.html` | Aplicación completa (interfaz y lógica). Único contenido publicado |
| `lib/validacion.mjs` | Validación, fixture y playoffs. Fuente de verdad |
| `lib/ldvv.mjs` | API: lectura, guardado y respaldos |
| `netlify/functions/datos.mjs` | Función `/api/datos` (Netlify Blobs) |
| `local/servidor.py` | Modo local |
| `tests/` | Pruebas con `node:test` |

## Comandos (Node 20 o superior)
    npm ci
    npm test
    npm run test:local   # requiere Python 3
    npm run incrustar    # obligatorio tras cambiar lib/validacion.mjs

## Reglas
- No editar a mano el bloque `validacion` de `public/index.html`.
- No subir `local/datos.json`, respaldos, `.env` ni la clave `LDVV_CLAVE`.
- La nómina (`players`, `pid`) no debe aparecer en la respuesta pública.
- No escribir ni restaurar datos en producción sin autorización del usuario.
- Cada corrección lleva su prueba; ejecutar `npm test` antes de darla por terminada.
- Al terminar una sesión, actualizar `docs/ESTADO.md`.
