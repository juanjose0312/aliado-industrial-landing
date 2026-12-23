/**
 * Revisión de cumplimiento de marca (Google Ads, "Prácticas comerciales inaceptables").
 * Recorre src/ y falla si encuentra términos que sugieran afiliación falsa u ofertas no confirmadas.
 *
 * Uso:  npm run check:marca
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(RAIZ, 'src');
const EXTENSIONES = ['.astro', '.ts', '.js', '.mjs', '.css', '.md', '.mdx', '.json', '.html', '.svg'];

const reglas = [
  {
    nombre: '"vactor" o "minivactor" en texto visible (es marca de Vactor Manufacturing; use "equipo de succión")',
    // Solo se permiten identificadores internos: tipoVactor, tipo-vactor, fotos.minivactor, claves "minivactor:" y valores del formulario.
    patron: /(mini)?vactor/gi,
    permitido: (linea, i) => /[\w.-]$/.test(linea.slice(0, i)) || /^(mini)?vactor\s*:/i.test(linea.slice(i)) || /valor:\s*'$/.test(linea.slice(0, i)),
  },
  { nombre: 'Número de modelo de otra marca (2100 / 2110)', patron: /2100|2110/g },
  { nombre: '"importad…" (importación no confirmada)', patron: /importad/gi },
  { nombre: '"hidroexcav…" (servicio no confirmado)', patron: /hidroexcav/gi },
  { nombre: '"autorizado/a" (afiliación)', patron: /autorizad[oa]s?\b/gi },
  { nombre: '"oficial" (afiliación)', patron: /\boficial(es)?\b/gi },
  { nombre: '"representante" (afiliación)', patron: /\brepresentantes?\b/gi },
  { nombre: 'Dominio aliadoindustrial.com sin .co (es de otra empresa)', patron: /aliadoindustrial\.com(?!\.co)/gi },
  {
    nombre: 'Marca de un fabricante de bombas (no se muestran marcas de terceros)',
    patron:
      /\b(nash|welch|siemens|rietschle|masport|honda|gast|toyama|adixen|pfeiffer|gardner\s+denver|conde|interpump|tuthill|kinney|busch|leybold|sihi|cat\s+pumps|pompetravaini|delaval)\b/gi,
  },
  { nombre: '"marcas que trabajamos" / "estas marcas" (sugiere relación con fabricantes)', patron: /marcas que trabajamos|(estas|esas) marcas/gi },
];

/**
 * Excepciones permitidas, solo por archivo + texto de la línea:
 * el aviso de no afiliación y la pregunta frecuente de distribuidores.
 */
const excepciones = [
  { archivo: 'src/config/site.ts', contiene: 'No somos distribuidores autorizados ni representantes de ningún fabricante de equipos de succión' },
  { archivo: 'src/pages/bombas-de-vacio.astro', contiene: "pregunta: '¿Son distribuidores autorizados?'" },
  { archivo: 'src/pages/bombas-de-vacio.astro', contiene: 'no es distribuidor autorizado ni representante de ningún fabricante de bombas de vacío' },
];

async function* archivos(dir) {
  for (const entrada of await readdir(dir, { withFileTypes: true })) {
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) yield* archivos(ruta);
    else if (EXTENSIONES.some((e) => entrada.name.endsWith(e))) yield ruta;
  }
}

const hallazgos = [];
let revisados = 0;
for await (const ruta of archivos(SRC)) {
  revisados++;
  const rel = relative(RAIZ, ruta).split(sep).join('/');
  // Los nombres de archivo también cuentan (p. ej. imágenes importadas).
  const lineas = (await readFile(ruta, 'utf8')).split(/\r?\n/);
  lineas.forEach((linea, n) => {
    if (excepciones.some((e) => e.archivo === rel && linea.includes(e.contiene))) return;
    for (const regla of reglas) {
      for (const m of linea.matchAll(regla.patron)) {
        if (regla.permitido?.(linea, m.index)) continue;
        hallazgos.push({ rel, linea: n + 1, regla: regla.nombre, texto: linea.trim().slice(0, 140) });
      }
    }
  });
}

// Nombres de archivos dentro de src/ (fotos, componentes)
for await (const ruta of (async function* recorrer(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const r = join(dir, e.name);
    if (e.isDirectory()) yield* recorrer(r);
    else yield r;
  }
})(SRC)) {
  const nombre = relative(RAIZ, ruta).split(sep).join('/');
  if (/(^|[^i])vactor/i.test(nombre.replace(/minivactor/gi, ''))) {
    hallazgos.push({ rel: nombre, linea: 0, regla: 'Nombre de archivo con "vactor"', texto: nombre });
  }
}

if (hallazgos.length === 0) {
  console.log(`check:marca OK — ${revisados} archivos revisados en src/, sin hallazgos.`);
} else {
  console.error(`check:marca: ${hallazgos.length} hallazgo(s)\n`);
  for (const h of hallazgos) console.error(`  ${h.rel}:${h.linea}  [${h.regla}]\n    ${h.texto}\n`);
  process.exit(1);
}
