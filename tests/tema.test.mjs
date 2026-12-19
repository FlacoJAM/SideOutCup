// Temas claro/oscuro: el fondo oscuro y la ilustración no cambian; el claro adapta la MISMA imagen; botones celestes sin alterar tamaño.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const css = html.slice(html.indexOf("<style>") + 7, html.indexOf("</style>"));
const refin = css.slice(css.indexOf("/* ===== Refinamiento visual"));
const fondoStyle = html.slice(html.indexOf('<style id="fondo">'));
const dataUrl = fondoStyle.match(/data:image\/\w+;base64,[A-Za-z0-9+/=]+/)[0];

const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (hex) => { const n = hex.replace("#", ""); const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("la ilustración original del fondo no cambia (hash fijo)", () => {
  // Si se reemplaza a propósito la imagen, actualiza este hash.
  assert.equal(createHash("sha256").update(dataUrl).digest("hex"), "cc36825872b568063e357b1e0dedf2aaac7bff27f5f9c5516a5852370de478fb");
  assert.equal(/url\(["']?(?!data:)[^)]*\.(png|jpe?g|webp|svg)/i.test(css), false, "no se añaden imágenes externas");
});

test("tema oscuro: la regla del fondo y la paleta base quedan intactas", () => {
  assert.ok(css.includes('body::before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(180deg,rgba(7,9,13,.34),rgba(7,9,13,.62)),var(--fondo) center/cover no-repeat}'));
  assert.ok(css.includes(":root:root:root{color-scheme:dark;--bg:#0d1016;--sf:#1b1f28;--ink:#e8edf6;--mut:#9aa7bf;"));
  assert.equal(/\[data-theme="dark"\]\s*body::before|:root:root:root\s*body::before/.test(refin), false, "el refinamiento no toca el fondo oscuro");
});

test("tema claro: usa la misma imagen (var(--fondo)) adaptada con CSS, sin imágenes nuevas", () => {
  assert.match(refin, /html\[data-theme="light"\] body::before\{background:var\(--fondo\) center\/cover no-repeat;filter:invert\(1\) hue-rotate\(180deg\)[^}]*mix-blend-mode:multiply/);
  assert.match(refin, /html\[data-theme="light"\] body::after\{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;background:linear-gradient/);
  assert.equal(/data:image|url\(/.test(refin), false);
});

test("tema claro: paleta gris frío / blanco humo / azul marino con contraste suficiente", () => {
  const v = (n) => refin.match(new RegExp("html\\[data-theme=\"light\"\\]:root:root\\{[^}]*--" + n + ":(#[0-9a-f]{6})"))[1];
  const [ink, mut, bg, sf, campo] = [v("ink"), v("mut"), v("bg"), v("sf"), v("nzi")];
  for (const fondo of [bg, sf, campo, "#eef2f8", "#fbfcff"]) { assert.ok(contraste(ink, fondo) >= 7, `ink sobre ${fondo}`); assert.ok(contraste(mut, fondo) >= 4.5, `mut sobre ${fondo}`); }
  assert.ok(contraste("#52627a", campo) >= 4.5, "marcador de posición");
});

test("botones: efecto celeste en hover (solo con puntero), teclado y táctil; contraste suficiente", () => {
  assert.match(refin, /@media \(hover:hover\)\{/);
  for (const estado of [":hover:not(:disabled)::after", ":focus-visible::after", ":active:not(:disabled)::after"]) assert.ok(refin.includes(estado), estado);
  const g = (n) => refin.match(new RegExp("--" + n + ":(#[0-9a-f]{6})"))[1];
  for (const fondo of [g("hv-a"), g("hv-b")]) { assert.ok(contraste(g("hv-ink"), fondo) >= 7, "texto del hover"); assert.ok(contraste(g("hv-bad"), fondo) >= 4.5, "texto rojo del hover"); }
});

test("botones: los estados no cambian tamaño ni posición (solo color, sombra, filtro, opacidad y anillo)", () => {
  const permitidas = new Set(["color", "box-shadow", "filter", "opacity", "outline-offset"]);
  let revisadas = 0;
  for (const m of refin.matchAll(/([^{}]*:(?:hover|focus-visible|active)[^{}]*)\{([^{}]*)\}/g)) {
    for (const d of m[2].split(";").map((s) => s.trim()).filter(Boolean)) { const prop = d.split(":")[0].trim(); assert.ok(permitidas.has(prop), `propiedad no permitida en estados: ${prop}`); revisadas++; }
  }
  assert.ok(revisadas >= 8);
});

test("botones con color propio conservan el suyo: #gfx naranja y descarga verde", () => {
  assert.ok(css.includes("#gfx:hover:not(:disabled){background:#f97316;color:#fff;"));
  assert.ok(css.includes(".btn.dl:hover:not(:disabled){background:#c9f0d6;color:#14532d"));
  assert.ok(refin.includes(":not(.dl):not(#gfx)"));
});

test("tarjetas doradas: borde dorado en ambos temas; en claro solo cambia la superficie interior", () => {
  assert.ok(css.includes(".leader .card.dorada{border:2px solid #f59e0b;padding:15px;box-shadow:0 0 15px rgba(245,158,11,.35)"));
  const claro = refin.match(/html\[data-theme="light"\] \.leader \.card\.dorada\{([^}]*)\}/)[1];
  assert.deepEqual(claro.split(";").filter(Boolean).map((d) => d.split(":")[0].trim()), ["background"]);
});

test("tarjetas destacadas: más anchas y sin barras de desplazamiento internas", () => {
  assert.ok(css.includes(".leader{margin-inline:calc(-1*clamp(0px,(100vw - 1000px)/2,66px))}"), "se ensanchan hasta 66 px por lado en pantallas grandes");
  assert.ok(css.includes(".leader .tw{overflow:visible}"));
  assert.ok(css.includes(".leader table.ranking{table-layout:fixed;width:100%}"));
  assert.ok(css.includes(".leader table.ranking th:first-child,.leader table.ranking td:first-child{width:auto;padding-left:10px;white-space:normal;overflow-wrap:anywhere}"), "el nombre se ajusta en vez de desbordar");
  assert.ok(css.includes("@media (max-width:820px){.leader{grid-template-columns:1fr}}"), "en tabletas pasan a una columna");
  assert.match(html, /<div class="tw"><table class="ranking"><tr><th>Jugador<\/th><th>PJ<\/th><th>Sets<\/th><th>Total<\/th><th>Por set<\/th>/);
  assert.ok(css.includes(".leader .card.dorada{border:2px solid #f59e0b;"), "el marco dorado no cambia");
});
