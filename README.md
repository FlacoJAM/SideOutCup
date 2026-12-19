[README.md](https://github.com/user-attachments/files/36593513/README.md)
# Side Out Cup · Sistema para crear tus Torneos

Página única (`public/index.html`) + una función de Netlify (`/api/datos`) que guarda
los datos en Netlify Blobs. Hay un modo local opcional (`local/`) para trabajar sin Netlify.

## Estructura

| Ruta | Qué es |
|---|---|
| `public/index.html` | La página. Es lo único que se publica (`netlify.toml` → `publish = "public"`). |
| `netlify/functions/datos.mjs` | **Única** función desplegable. Ruta `/api/datos`, almacén `ldvv`, clave `datos`. |
| `lib/ldvv.mjs` | Lógica de la API: lectura, guardado validado y puntos de restauración. |
| `lib/validacion.mjs` | Validación de los datos. Se usa en la función y se copia dentro de la página. |
| `scripts/incrustar.mjs` | Copia `lib/validacion.mjs` dentro de `public/index.html`. |
| `tests/` | Pruebas con almacén en memoria (no necesitan Netlify). |
| `local/` | Servidor local (`servidor.py`, `iniciar-torneos.bat`). Guarda en `local/datos.json`. |

## Pruebas (Node.js 20 o superior)

```
npm test               # pruebas de la API, la validación, los cálculos y la página
npm run incrustar      # tras cambiar lib/validacion.mjs
```
`npm test` falla si la validación de la página no es idéntica a la de `lib/`.

## Publicar en Netlify

1. Sube a GitHub el **contenido** descomprimido de esta carpeta (rama `main`).
2. En Netlify importa el repositorio (la configuración sale de `netlify.toml`).
3. En *Environment variables* crea `LDVV_CLAVE`: clave larga (16 caracteres o más), marcada como secreta y disponible para *Functions*.
   No la escribas en ningún archivo (`netlify.toml` no sirve: las funciones no leen esas variables).
4. Netlify ejecuta `npm test` antes de publicar: si una prueba falla, no se despliega. La clave debe tener 16 caracteres o más (si es más corta, el guardado queda bloqueado).
5. Vuelve a desplegar (*Deploys → Trigger deploy*) para que la función tome la clave.
6. Abre el sitio, pulsa **Acceso administrador** e ingresa la clave.

La clave se comprueba en el servidor. El navegador del administrador la recuerda hasta pulsar **Cerrar sesión de administrador**.

## Modo local

Con Python 3: doble clic en `local/iniciar-torneos.bat` y usa http://localhost:8000 (abrir el HTML con doble clic no guarda en el PC).
Los datos quedan en `local/datos.json`, con copias en `local/respaldos/`. No pide clave.
Pruebas del modo local: `npm run test:local`.

## Funciones de la página

- **Géneros:** Femenino, Masculino y Mixto (cada uno con su color).
- **Categorías:** las predefinidas (Libre, +30, +40, Newcom, Sub-12 a Sub-21) y las propias. El administrador las agrega desde
  «Otra categoría…» en el formulario de equipos o desde el botón **Categorías**, donde también puede cambiar el nombre de cualquiera
  (se actualiza en equipos y llaves) o eliminar las que no tengan equipos. Se guardan en los datos (`categorias`).
- **Carga de partidos por división:** en Resultados y Programación se elige primero la división (categoría, género y nivel) y los
  selectores de equipo local y visitante listan solo los equipos de esa división; la pestaña activa y la última división usada se recuerdan.
- **Fixture automático por turnos:** se configuran la hora de inicio de jornada (08:00 por defecto), la hora del último turno (22:00) y las canchas
  disponibles (mínimo 1). Se generan turnos de 1 hora (ambos extremos incluidos) y cada jornada se llena al máximo (turnos × canchas) antes de abrir la
  siguiente. Un equipo juega hasta 3 partidos por jornada y nunca dos a la misma hora; en cada turno se prefieren cruces de equipos que no jugaron en el
  turno anterior. Con varias canchas el lugar lleva «· Cancha N». El algoritmo está en `lib/validacion.mjs` (`armarCalendario`).
- **Nómina de jugadores** (solo administrador), **fixture automático** todos contra todos, **Playoffs** de 4 u 8 equipos.
- **Fixture descargable** por equipo o de **todos los equipos** (de la pestaña de división elegida) en un solo Excel.
- **Panel de escudo** a la derecha del encabezado: opcional, se activa y edita desde **Editar liga** (imagen, leyenda y mostrar/ocultar).
- **Torneos con fase de grupos** (pestaña Torneos): bombos, sorteo serpentín y calendario todos contra todos. Al crear el torneo se generan sus partidos en
  Programación (etiquetados «Grupo A», «Grupo B»…); los resultados se cargan desde Programación o desde la tarjeta «Partidos de grupos por jugar» de Resultados y
  alimentan las tablas por grupo de Posiciones y la llave de Playoffs (se rellena sola con los clasificados). Un torneo por división; **Descargar fixture** (Excel o CSV).
- **Mejores jugadores:** tarjetas destacadas con marco dorado para Mejor sacador y Mejor atacante.
- **Vista pública** de solo lectura: `?modo=publico` (el administrador la copia con **Copiar enlace público**).

## Apariencia

- Dos temas con interruptor en la barra: **oscuro** (por defecto) y **claro**. El oscuro usa la imagen de fondo original (WebP incrustada en `public/index.html`,
  bloque `<style id="fondo">`; para cambiarla, reemplaza el contenido de `url(...)` en ese bloque). El claro usa **esa misma imagen** adaptada solo con CSS
  (invertida y suavizada sobre un azul hielo), con paneles blanco humo, campos gris azulado y texto azul marino. Los botones se iluminan en celeste al pasar el
  cursor, al enfocarlos con el teclado y al pulsarlos; «Generar fixture automático» conserva su naranja y las tarjetas de Mejor sacador/atacante su marco dorado.
  `tests/tema.test.mjs` protege la imagen (hash), la regla del fondo oscuro y la paleta.
- **Escudos** (equipos, liga y panel del encabezado): se conserva la transparencia, se recortan los márgenes transparentes,
  no se deforman y, si el fondo es de un solo color (p. ej. blanco), se vuelve transparente (se puede desactivar en **Editar liga**).

## Respaldos

El administrador ve **Puntos de restauración** en la página: automáticos (uno cada 10 minutos como máximo, últimos 30),
manuales (hasta 50) y “antes de restaurar”. Restaurar guarda antes el estado actual. También hay copia JSON y
“Restaurar desde copia” (validada antes de aplicarse).

## Seguridad (estado actual)

- Todo dato se valida al guardar, importar y restaurar; la página descarta lo inválido y avisa al administrador.
- Los escudos solo se aceptan como imagen en base64 (png, jpeg, webp, gif; máx. 200 KB).
- Cabeceras de seguridad y CSP en `netlify.toml`.
- Pendiente (ver auditoría): sesión de administrador con cookie, control de conflictos entre dos pestañas,
  decisión sobre qué datos de jugadores son públicos.
