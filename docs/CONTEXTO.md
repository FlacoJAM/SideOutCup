# CONTEXTO · Side Out Cup — Sistema para crear tus Torneos

Complementa a `AGENTS.md` (reglas y comandos). Aquí: arquitectura, datos, reglas de competencia y estado.

## Arquitectura
- **Página única** `public/index.html`: CSS + 2 `<script>`; ExcelJS 4.4.0 y Google Fonts por CDN; fondo WebP en `<style id="fondo">`. Interfaz toda en español.
- **API** `/api/datos`: `netlify/functions/datos.mjs` (Netlify Blobs; lógica en `lib/ldvv.mjs`: lectura, guardado validado y puntos de restauración). La clave de administrador es una variable de entorno de Netlify (cabecera `x-clave`; 401 si falla).
- **Validación** `lib/validacion.mjs` (fuente de verdad). `scripts/incrustar.mjs` la copia a la página entre `/* >>> validacion` y `/* <<< validacion */`; `npm test` falla si no son idénticas. Modo local: `local/servidor.py`.
- Funciones del bloque incrustado: `normalizar`, `calcularTabla`, `calcularTablasGrupos`, `armarLlave`, `armarCalendario`, `armarCalendarioGrupos`, `distribuirSerpentin`, `generarCrucesPlayoffGrupos`, `puedeCambiarSemillas`, `marcadorValido`, `setsGanados`, `horaMas`, `sumarDias`, `turnosDelDia`, `todosContraTodos`.

## Persistencia y modos
- Estado global `let S`. `save()` → `localStorage['voley_gestor_v1']` y, con servidor, `push()` (POST). `recarga()`/`adoptar(d)` leen del servidor. Otras claves locales: `ldvv_clave` (clave admin) y `ldvv_tema` (tema); los tests de la página dependen de estos nombres, no renombrarlos sin actualizar `tests/pagina.test.mjs`.
- `PUB` = `?modo=publico`; `lectura()` = `PUB || (nube() && !admin)` oculta edición. Todo dato pasa por `normalizar(d)` → `{datos, errores}`; con errores no se guarda. Límites: equipos 300, jugadores 5000, partidos 5000, programados 5000, estadísticas 10000, playoffs 100, torneos 50, escudo 200 KB.

## Objeto de datos `S`
```
{ schemaVersion:1, categorias:[...],                               // 1–40, ≤24 car., sin "|" ni " · "
  liga?:{nombre,eslogan,logo,panel?},                              // por defecto «Side Out Cup» / «Sistema para crear tus Torneos»
  scoringRules:{winClean:3,winTieBreak:2,lossTieBreak:1,lossClean:0}, rankingOrder:"wins"|"points",
  clasificacion:{ "<gkey>": {scoringRules,rankingOrder} },
  teams:[{id,name,gen:"Femenino|Masculino|Mixto",edad,cat:"Competitiva|Recreativa|Primera|Segunda",logo?,group?}],
  players:[{id,t,nombre,num:0-99}],                                // nómina: no debe salir en la respuesta pública
  matches:[{id,j:1-99,a,b,sets:[[25,20],…],sid?,tid?,gid?}],       // sid=partido programado; tid/gid=torneo/grupo
  sched:[{id,fecha,hora,lugar,a,b,jor:0-99,tid?,gid?}],
  stats:[{id,j,p,pid,t,pj,st,ac,at}],                              // pj partidos, st sets, ac aces, at puntos de ataque
  playoffs:[{id,div,size:4|8,seeds:[teamId|null],res:{"r0-m0":{a,b,sets}},auto?}],
  torneos:[{id,nombre,division,bombos,grupos:[{id,nombre,equipos}],scoringRules,rankingOrder}],
  rev?:int }                                                       // versión de guardado: la pone el servidor (+1 por guardado/restauración); si el cliente envía un `rev` viejo, 409
```
`div(t)` = `"edad · cat · gen"` (playoffs, torneos, tablas); `gkey(t)` = `"edad|gen"` (filtros).

## Pestañas (`TABS`)
`eq` Equipos · `pr` Programación · `pa` Resultados · `po` Posiciones · `pl` Playoffs · `to` Torneos · `es` Mejores jugadores. `render()` repinta la pestaña; un único `click` global despacha por `data-*`.

## Reglas de competencia
- Marcador válido: 2–5 sets; 2-0, 2-1, 3-0, 3-1, 3-2. Puntos: diferencia ≥2 sets → `winClean` (3); si no `winTieBreak` (2); derrotas 0/1.
- Orden (`calcularTabla`): `wins` = PG y luego puntos; `points` = puntos y luego PG; luego cociente de sets y de puntos (denominador 0 = infinito).
- Grupos: `distribuirSerpentin` → `armarCalendarioGrupos` → `calcularTablasGrupos`. Playoffs: pares 4 → [0,3],[1,2]; 8 → [0,7],[3,4],[1,6],[2,5].

## Integración torneos de grupos (código añadido)
`grupoDe`, `matchDe`, `cardPendGr`, `dlgResultadoGrupo`, `descargarFixtureGrupos`, `seedsDesdeGrupos`, `syncPO` (llave `auto`; `fijarSemilla` la desactiva), `tablasDivision` (torneo, campo «Grupo» de equipos o tabla única). Reglas de integridad: un torneo por división (máx. 50); eliminar un equipo de un torneo elimina el torneo con sus `sched`/`matches` (`tid`); no se cambia la división de un equipo en un torneo. Tarjetas `.card.dorada` en Mejores jugadores.

## Estado y pendientes
- `npm test`: 69 de 69 (incluye `tests/grupos.test.mjs`). `npm run test:local`: 7 de 7. Casos de navegador (flujo completo de torneos, borrado/edición de equipos, `localStorage` vacío/roto/bloqueado, Excel y CSV) se probaron aparte con un navegador simulado.
- La validación (`lib/validacion.mjs`) conserva campos desconocidos de cada entidad y de nivel superior (compatibilidad con versiones futuras); los tests lo reflejan.
- Pendiente: probar el despliegue real en Netlify con los campos nuevos (`tid`, `gid`, `sid`, `auto`, `group`) y la carga de partidos de grupo con la clave de administrador.
- Riesgos: `matchDe`/`grupoDe` se evalúan por fila (indexar por `sid` con muchos partidos); una llave de 4 con 3 grupos puede repetir grupo en la 1.ª ronda.
- Nota: el criterio de enfrentamiento directo se menciona en el texto de Posiciones; el orden implementado en `calcularTabla` es puntos/victorias, cociente de sets y cociente de puntos.

## Temas visuales (claro/oscuro)
- Oscuro = sin atributo `data-theme` (por defecto); claro = `html[data-theme="light"]`. La elección se guarda en `localStorage['ldvv_tema']`.
- Variables de color en `:root:root:root{...}` (oscuro) y `html[data-theme="light"]:root:root{...}` (claro, y de nuevo en el bloque «Refinamiento visual» al final del `<style>` principal, que gana por orden). Tokens del hover celeste: `--hv-a`, `--hv-b`, `--hv-ink`, `--hv-bad`, `--hv-ring`, `--hv-glow`.
- Fondo: `<style id="fondo">` define `--fondo` (WebP original). Oscuro: `body::before` con degradado oscuro + `var(--fondo)` (no tocar). Claro: `body::before` con la misma imagen + `filter:invert(1) hue-rotate(180deg)…` + `mix-blend-mode:multiply`, y `body::after` como velo hielo.
- Botones: `.btn`, `.sub button` y `nav button` usan un `::after` celeste (opacidad 0 → 1) en hover (`@media (hover:hover)`), `:focus-visible` y `:active`. El color del texto lleva `!important` porque algunos botones traen `style="color:var(--ink)"`. Excepciones: `#gfx` (naranja) y `.btn.dl` (verde).
- Reglas: no editar el fondo oscuro; no añadir imágenes; los estados no pueden cambiar tamaño ni posición (lo verifica `tests/tema.test.mjs`).
