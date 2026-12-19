// Comprobaciones estáticas de public/index.html.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aplicar } from "../scripts/incrustar.mjs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const script = html.slice(html.lastIndexOf("<script>") + 8, html.lastIndexOf("</script>"));

test("la validación incrustada en la página es idéntica a lib/validacion.mjs", () => {
  assert.equal(aplicar(html), html, "ejecuta: npm run incrustar");
});

test("el JavaScript de la página tiene sintaxis válida", () => {
  assert.doesNotThrow(() => new Function(script));
});

test("no usa avisos bloqueantes del navegador", () => {
  assert.equal(/\b(alert|confirm|prompt)\(/.test(script), false);
});

test("los escudos siempre pasan por logoValido antes de usarse", () => {
  for (const m of script.matchAll(/<img[^`]*src="\$\{([^}]+)\}"/g)) assert.match(m[1], /^(t\.logo|L\.logo)$/);
  assert.match(script, /const crest=t=>t&&logoValido\(t\.logo\)/);
});

test("descargar el Excel no guarda datos", () => {
  const f = script.slice(script.indexOf("async function excel("), script.indexOf("async function fixture("));
  assert.equal(/\bsave\(/.test(f), false);
});

test("la barra de pestañas incluye Playoffs y Torneos entre Posiciones y Mejores jugadores", () => {
  assert.match(script, /\['po','Posiciones'\],\['pl','Playoffs'\],\['to','Torneos'\],\['es','Mejores jugadores'\]/);
});

test("el modo público (?modo=publico) fuerza solo lectura e ignora la clave guardada", () => {
  assert.match(script, /const PUB=new URLSearchParams\(location\.search\)\.get\('modo'\)==='publico'/);
  assert.match(script, /lectura=\(\)=>PUB\|\|\(nube\(\)&&!admin\)/);
  assert.match(script, /clave=PUB\?''/);
});

test("el enlace público copia ?modo=publico y solo lo ve el administrador de la versión publicada", () => {
  assert.match(script, /location\.origin\+location\.pathname\+'\?modo=publico'/);
  assert.match(script, /pb\.hidden=!\(nube\(\)&&admin&&!PUB\)/);
});

test("el campo Jugador de las estadísticas es un menú alimentado por la nómina", () => {
  assert.match(script, /<select id="sp">\$\{jOpts\(/);
  assert.equal(/<input id="sp"/.test(script), false, "ya no hay texto libre");
});

test("las tablas se adaptan al celular sin desbordar", () => {
  assert.match(html, /table\.apilar td::before\{content:attr\(data-label\)/);
  assert.match(script, /function movil\(\)/);
});

test("género Mixto con su propio color y categorías editables desde el panel de administrador", () => {
  assert.match(html, /\.gx\{background:var\(--xb\)/);
  assert.match(script, /g==='Mixto'\?' gx'/);
  assert.match(script, /function dlgCategorias\(\)/);
  assert.match(script, /<option value=\\"__otra\\">|<option value="__otra">/);
  assert.equal(/\bEDAD\b/.test(script.replace(/EDAD_BASE/g, "")), false, "ya no se usa la lista fija de categorías");
});

test("panel de escudo a la derecha del encabezado, opcional y editable", () => {
  assert.match(html, /<div id="pnl" class="pnl" hidden><\/div>/);
  assert.match(script, /Mostrar el panel de escudo/);
  assert.match(script, /panel:\{mostrar:d\.querySelector\('#pm1'\)\.checked/);
});

test("el fixture permite descargar todos los equipos en un solo Excel", () => {
  assert.match(script, /<option value=\\"__todos\\">|<option value="__todos">/);
  assert.match(script, /const todos=sel\.value==='__todos'/);
});

test("fondo con imagen incrustada y tema neumórfico oscuro (sin la marca de agua anterior)", () => {
  assert.match(html, /<style id="fondo">[^<]*--fondo:url\("data:image\/webp;base64,[A-Za-z0-9+\/=]{1000,}/);
  assert.match(html, /Tema neumórfico oscuro sobre imagen de fondo/);
  assert.match(html, /body::before\{content:"";position:fixed;inset:0;z-index:-1;[^}]*var\(--fondo\)/);
  assert.equal(html.includes("--wm:"), false);
});

test("los escudos conservan la transparencia y la proporción", () => {
  assert.match(script, /function quitarFondo\(/);
  assert.match(script, /function procesarLogo\(/);
  assert.match(script, /class=\\"crest lg\\"|class="crest lg"/);
  assert.match(html, /\.crest\.lg\{background:none;box-shadow:none;border-radius:0;object-fit:contain/);
  assert.match(script, /Math\.min\(96\/i\.width,96\/i\.height\)/, "el Excel tampoco estira los escudos");
});

test("Resultados y Programación cargan solo los equipos de la división elegida", () => {
  assert.match(script, /<select id="md">\$\{optsDiv\(opsD,actD\)\}<\/select>/);
  assert.match(script, /<select id="qd">\$\{optsDiv\(opsD,actD\)\}<\/select>/);
  assert.match(script, /<select id="ma">\$\{optsEq\(actD&&actD\.k,e&&e\.a\)\}<\/select>/);
  assert.equal(/tsel/.test(script), false, "ya no se listan todos los equipos mezclados");
  assert.match(script, /e\.target\.id==='md'\|\|e\.target\.id==='qd'/);
});

test("el generador de fixture usa turnos de 1 hora, canchas y el calendario compartido", () => {
  assert.match(script, /<input type="time" id="gh" value="08:00">/);
  assert.match(script, /<input type="time" id="gu" value="22:00">/);
  assert.match(script, /<input type="number" id="gc" min="1" max="20" value="1">/);
  assert.match(script, /armarCalendario\(\{equipos:o\.teams/);
  assert.match(script, /' · Cancha '\+p\.cancha/);
  assert.equal(/planFixture|id="gg"/.test(script), false, "ya no existen los minutos entre partidos");
});

test("Mejores jugadores: selector Categoría / División que filtra los equipos (solo nombre) antes del selector de jugador", () => {
  assert.match(script, /Categoría \/ División<select id="sd">\$\{optsDivEs\(dEs\(e\)\)\}<\/select>/);
  assert.match(script, /Equipo<select id="st">\$\{optsEqEs\(dEs\(e\),e&&e\.t\)\}<\/select>/);
  assert.match(script, /'<option value="">Todas las categorías<\/option>'/);
  assert.match(script, /e\.target\.id==='sd'/);
});

test("selector de tema: interruptor en la barra, preferencia guardada y variables del modo claro", () => {
  assert.match(html, /<nav class="barra"><div role="tablist" id="tabs"><\/div><button id="tema" type="button" role="switch"/);
  assert.match(html, /localStorage\.setItem\('ldvv_tema',t\)/);
  assert.match(html, /html\[data-theme="light"\]:root:root\{color-scheme:light;--bg:#f4f6f9;--sf:#ffffff;--ink:#1e293b/);
  assert.match(html, /--nz:#ffffff;--nzi:#eef1f6/);
});
