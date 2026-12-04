// Actualizador del calendario de torneos de Go de El Cercado.
// Lo ejecuta GitHub Actions una vez al día. Junta las fuentes y escribe docs/torneos.json,
// que GitHub Pages publica para que el calendario del blog lo lea.
//
// Uso local:  node scripts/actualizar.js
// Requiere Node 18 o superior (usa fetch integrado). Sin dependencias.

const fs = require("fs");
const path = require("path");
const P = require("./parsers.js");

const RAIZ = path.join(__dirname, "..");
const SALIDA = path.join(RAIZ, "docs", "torneos.json");
const MANUALES = path.join(RAIZ, "torneos-manuales.json");
const ENLACES = path.join(RAIZ, "enlaces-oficiales.json");

const MESES_ASIA = 4;      // mes actual + 3 siguientes
const MESES_AGA = 6;       // mes actual + 5 siguientes
const PAUSA_MS = 800;      // pausa entre peticiones a una misma web, por cortesía
const UA = "ElCercadoCalendario/1.0 (+https://elcercado.es; calendario de torneos de Go)";

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const hoyISO = () => new Date().toISOString().slice(0, 10);

async function pedir(url, tipo = "text", extra = {}) {
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.8", ...extra } });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("HTTP " + r.status);
      return tipo === "json" ? await r.json() : await r.text();
    } catch (e) {
      if (intento === 3) { console.warn("  ! No se pudo leer", url, "-", e.message); return null; }
      await dormir(2000 * intento);
    }
  }
}

function leerJSON(ruta, defecto) {
  try { return JSON.parse(fs.readFileSync(ruta, "utf8")); } catch (e) { return defecto; }
}

// --- Asia y mundiales --------------------------------------------------------
async function asia(hoy) {
  const eventos = [];
  const d = new Date(hoy + "T00:00:00Z");
  // Se empieza en el mes anterior: así se conocen las copas mundiales en curso aunque su
  // próxima fase aún no esté en el calendario mensual
  for (let i = -1; i < MESES_ASIA; i++) {
    const f = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i, 1));
    const url = `${P.K2SS}/json/schedules/${f.getUTCFullYear()}/${String(f.getUTCMonth() + 1).padStart(2, "0")}.json`;
    const lista = await pedir(url, "json");
    if (lista) eventos.push(...P.parseK2ssMes(lista));
    await dormir(PAUSA_MS);
  }
  const futuros = eventos.filter((e) => (e.fecha_fin || e.fecha) >= hoy);

  // Jugadores: se leen las fichas de los torneos con partidas por el título, finales o copas por eliminación
  const fichas = new Map();
  const ficha = async (ruta) => {
    if (!fichas.has(ruta)) { fichas.set(ruta, await pedir(P.K2SS + ruta)); await dormir(PAUSA_MS); }
    return fichas.get(ruta);
  };
  for (const e of futuros) {
    if (!e._ficha) continue;
    if (!/title match|final|cup \d+(st|nd|rd|th) round|nongshim/i.test(e._original)) continue;
    const r = P.jugadoresK2ss(await ficha(e._ficha), e);
    e.jugadores = r.jugadores;
    if (r.lugar) e.lugar = r.lugar;
  }

  // Lo que anuncian las fichas de todos los torneos y aún no está en el calendario mensual:
  // fases de copas (p. ej. la 3.ª fase de la Nongshim Cup), partidas por el título y partidas de finales
  const torneos = new Map();
  for (const e of eventos) if (e._ficha && !torneos.has(e._ficha)) torneos.set(e._ficha, e);
  let fases = 0;
  for (const [ruta, base] of torneos) {
    for (const f of P.futurosK2ss(await ficha(ruta), base, hoy)) {
      const fin = f.fecha_fin || f.fecha;
      const yaEsta = futuros.some((e) => e._ficha === ruta && (f._fase ? e.fecha >= f.fecha && e.fecha <= fin : e.fecha === f.fecha));
      if (!yaEsta) { futuros.push(f); fases++; }
    }
  }
  console.log(`Asia: ${futuros.length} eventos (${fichas.size} fichas leídas; ${fases} partidas o fases futuras añadidas desde las fichas)`);
  return futuros;
}

// --- Europa ------------------------------------------------------------------
async function europa(hoy) {
  const lista = await pedir("https://www.eurogofed.org/incs/egf-calendar.json", "json");
  const ev = P.parseEGF(lista, hoy);
  const mundo = P.parseEGFMundial(await pedir("https://www.eurogofed.org/calendar/world.html"), hoy);
  console.log(`Europa: ${ev.length} torneos; mundiales amateur: ${mundo.length}`);
  return ev.concat(mundo);
}

// --- Norteamérica --------------------------------------------------------------
// La rejilla del calendario trae nombre y fechas de cada evento. La ficha .ics de cada evento
// (que da la hora oficial) solo responde con una sesión de navegador: se intenta con cookies
// y, si no funciona, se usan las fechas de la rejilla (sin hora).
async function norteamerica(hoy) {
  const base = `${P.AGA}/content.aspx?page_id=4001&club_id=454497`;
  const info = {};
  const ids = new Set();
  const leer = async (url) => {
    const html = await pedir(url);
    P.idsAGA(html).forEach((x) => ids.add(x));
    Object.assign(info, P.rejillaAGA(html));
  };
  await leer(`${base}&reset=1&ecbl=36663`);
  const d = new Date(hoy + "T00:00:00Z");
  for (let i = 0; i < MESES_AGA; i++) {
    const f = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i, 15));
    const mm = String(f.getUTCMonth() + 1).padStart(2, "0"), aa = f.getUTCFullYear();
    await leer(`${base}&action=cira&vd=${mm}/15/${aa}`);
    await dormir(PAUSA_MS);
  }

  // Sesión con cookies para intentar las fichas .ics
  let cookies = "";
  try {
    const r = await fetch(`${base}&reset=1&ecbl=36663`, { headers: { "User-Agent": UA, "Accept-Language": "en-US" } });
    const sc = typeof r.headers.getSetCookie === "function" ? r.headers.getSetCookie() : [];
    cookies = sc.map((c) => c.split(";")[0]).join("; ");
    await r.text();
  } catch (e) {}

  const eventos = [];
  let conHora = 0, soloFecha = 0;
  for (const id of ids) {
    let e = null;
    try {
      const r = await fetch(`${P.AGA}/events2/event_vcalendar.aspx?event_id=${id}`, {
        headers: { "User-Agent": UA, Referer: `${base}&reset=1&ecbl=36663`, ...(cookies ? { Cookie: cookies } : {}) },
      });
      if (r.ok) e = P.parseVcalAGA(await r.text(), id);
    } catch (err) {}
    await dormir(300);
    if (e) conHora++;
    else { e = P.eventoRejillaAGA(info[id], id); if (e) soloFecha++; }
    if (e && (e.fecha_fin || e.fecha) >= hoy) eventos.push(e);
  }
  console.log(`Norteamérica: ${eventos.length} torneos (de ${ids.size} eventos revisados; ${conHora} con hora oficial, ${soloFecha} solo con fecha)`);
  return eventos;
}

// --- Montaje -------------------------------------------------------------------
async function main() {
  const hoy = hoyISO();
  const anterior = leerJSON(SALIDA, null);
  const resultados = {};
  for (const [clave, fn] of [["asia", asia], ["europa", europa], ["norteamerica", norteamerica]]) {
    try { resultados[clave] = await fn(hoy); }
    catch (e) { console.warn(`! Error en ${clave}:`, e.message); resultados[clave] = null; }
  }

  // Si una fuente falla hoy, se conservan sus eventos de ayer (para no vaciar esa parte del calendario)
  const deFuente = { asia: ["k2ss"], europa: ["egf"], norteamerica: ["aga"] };
  let eventos = [];
  for (const clave of Object.keys(resultados)) {
    if (resultados[clave] && resultados[clave].length) eventos.push(...resultados[clave]);
    else if (anterior) {
      const viejos = (anterior.eventos || []).filter((e) => deFuente[clave].includes(e.fuente) && (e.fecha_fin || e.fecha) >= hoy);
      if (viejos.length) console.warn(`  (se mantienen ${viejos.length} eventos anteriores de ${clave})`);
      eventos.push(...viejos);
    }
  }

  // Torneos añadidos a mano
  const manuales = leerJSON(MANUALES, { torneos: [] }).torneos || [];
  for (const m of manuales) {
    if (!m.fecha || (m.fecha_fin || m.fecha) < hoy) continue;
    eventos.push({ region: "europa", ronda: "", jugadores: [], fecha_fin: null, hora_utc: null, lugar: "", enlace: "", ...m, fuente: "manual" });
  }

  // Enlaces oficiales: si el nombre del torneo coincide, se usa ese enlace en lugar del de la fuente
  const oficiales = leerJSON(ENLACES, {});
  for (const e of eventos) {
    for (const [nombre, url] of Object.entries(oficiales)) {
      if (nombre.startsWith("_")) continue;
      if (e.torneo.toLowerCase() === nombre.toLowerCase()) { e.enlace_fuente = e.enlace; e.enlace = url; }
    }
  }

  // Limpieza, orden e identificadores
  const vistos = new Set();
  eventos = eventos
    .map((e) => {
      const o = { ...e };
      for (const k of Object.keys(o)) if (k.startsWith("_")) delete o[k];
      if (!o.fecha_fin) delete o.fecha_fin;
      if (!o.hora_utc) delete o.hora_utc;
      if (!o.jugadores || !o.jugadores.length) delete o.jugadores;
      if (!o.ronda) delete o.ronda;
      if (!o.lugar) delete o.lugar;
      return o;
    })
    .filter((e) => {
      const k = [e.fuente, e.torneo, e.ronda, e.fecha].join("|");
      if (vistos.has(k)) return false;
      vistos.add(k); return true;
    })
    .sort((a, b) => (a.hora_utc || a.fecha).localeCompare(b.hora_utc || b.fecha) || a.torneo.localeCompare(b.torneo));

  const salida = {
    actualizado: new Date().toISOString(),
    fuentes: [
      { id: "k2ss", nombre: "Go to Everyone!", url: "https://gotoeveryone.k2ss.info/schedules/" },
      { id: "egf", nombre: "European Go Federation", url: "https://www.eurogofed.org/calendar/" },
      { id: "aga", nombre: "American Go Association", url: "https://www.usgo.org/content.aspx?page_id=4001&club_id=454497" },
      { id: "manual", nombre: "El Cercado", url: "https://elcercado.es" },
    ],
    eventos,
  };
  fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
  fs.writeFileSync(SALIDA, JSON.stringify(salida, null, 1));
  console.log(`Listo: ${eventos.length} eventos en docs/torneos.json`);
}

main().catch((e) => { console.error(e); process.exit(1); });
