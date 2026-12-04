// Funciones que convierten los datos de cada fuente en eventos del calendario.
// Sin dependencias: funcionan igual en Node y en un navegador (así se pueden probar en cualquier sitio).

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
function limpiar(s) {
  return String(s || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

// "Ichiriki Ryo (Oza)" / "(cn)Yang Dingxin(9d)" -> "Ichiriki Ryo" / "Yang Dingxin"
function nombreJugador(s) {
  return limpiar(s)
    .replace(/^\((?:jp|kr|cn|tw|wr)\)\s*/i, "")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .trim();
}

const ORDINALES = { "1st": "1.ª", "2nd": "2.ª", "3rd": "3.ª" };
function ordinal(s) {
  return ORDINALES[s] || s.replace(/(\d+)th/, "$1.ª");
}

// ---------------------------------------------------------------------------
// Asia y torneos mundiales: Go to Everyone! (gotoeveryone.k2ss.info)
// ---------------------------------------------------------------------------
const K2SS = "https://gotoeveryone.k2ss.info";
const REGION_K2SS = { jp: "japon", kr: "corea", cn: "china", tw: "taiwan", wr: "mundial" };

// Traduce la parte de la ronda ("title match 4", "tournament semifinals"...) al español.
function traducirRonda(r) {
  let s = " " + r.trim() + " ";
  const reglas = [
    [/ title match (\d+) /i, " Final por el título, partida $1 "],
    [/ title match /i, " Final por el título "],
    [/ challenger decision match /i, " Partida por el aspirante "],
    [/ tournament /i, " "],
    [/ league /i, " Liga "],
    [/ preliminary /i, " Previa "],
    [/ final round (\d+) /i, " Final, partida $1 "],
    [/ final round /i, " Final "],
    [/ semifinals /i, " Semifinales "],
    [/ quarterfinals /i, " Cuartos de final "],
    [/ final /i, " Final "],
    [/ playoff /i, " Desempate "],
    [/ and /gi, " y "],
    [/ round /gi, " ronda "],
    [/ stage /gi, " fase "],
    [/ main /gi, " principal "],
  ];
  for (const [re, rep] of reglas) s = s.replace(re, rep);
  s = s.replace(/(\d+)(st|nd|rd|th)/g, (m) => ordinal(m));
  s = s.replace(/\s+/g, " ").trim().toLowerCase();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

// "Oza title match 4" -> { torneo: "Oza", ronda: "Final por el título, partida 4" }
function separarNombreK2ss(nombre) {
  let n = limpiar(nombre);
  let hasta = null;
  const mu = n.match(/\s*\(until (\d{4}-\d{2}-\d{2})\)\s*$/i);
  if (mu) { hasta = mu[1]; n = n.slice(0, mu.index).trim(); }
  const m = n.match(/^(.*?)\s+((?:title match|tournament|league|preliminary|challenger decision match|final|semifinals|quarterfinals|\d+(?:st|nd|rd|th) (?:round|stage)|main).*)$/i);
  let torneo = m ? m[1] : n;
  const ronda = m ? traducirRonda(m[2]) : "";
  torneo = torneo.replace(/^\d+(?:st|nd|rd|th)\s+/i, "").replace(/^Female /i, "Women's ");
  return { torneo, ronda, hasta, original: n };
}

// Lista mensual en formato JSON: [{date, items:[{name, link}]}]
function parseK2ssMes(lista) {
  const eventos = [];
  for (const dia of lista || []) {
    for (const it of dia.items || []) {
      const partes = separarNombreK2ss(it.name);
      const cod = (String(it.link || "").match(/^\/news\/([a-z]{2})\//) || [])[1];
      eventos.push({
        region: REGION_K2SS[cod] || "mundial",
        torneo: partes.torneo,
        ronda: partes.ronda,
        jugadores: [],
        fecha: dia.date,
        fecha_fin: partes.hasta,
        hora_utc: null,
        lugar: "",
        enlace: it.link ? K2SS + it.link : K2SS + "/schedules/",
        fuente: "k2ss",
        _original: partes.original,
        _ficha: it.link || null,
      });
    }
  }
  return eventos;
}

// Busca jugadores (y lugar) para un evento en la ficha HTML del torneo.
function jugadoresK2ss(html, evento) {
  const res = { jugadores: [], lugar: "" };
  if (!html) return res;
  const original = evento._original || "";

  // 1) Partidas por el título: tabla "Title match"
  if (/title match/i.test(original)) {
    const i = html.indexOf("Title match</h3>");
    if (i >= 0) {
      const tabla = html.slice(i, html.indexOf("</TABLE>", i) > 0 ? html.indexOf("</TABLE>", i) : html.indexOf("</table>", i));
      const filas = tabla.split(/<TR[^>]*>/i).slice(2); // la primera fila es la cabecera
      for (const f of filas) {
        const td = f.match(/<TD[^>]*>([\s\S]*?)<\/TD>/i);
        if (td) { const n = nombreJugador(td[1]); if (n) res.jugadores.push(n); }
      }
      // Lugar de esa partida, desde la cabecera
      const cab = tabla.split(/<TH[^>]*>/i).slice(1).map((c) =>
        Array.from(c.matchAll(/tournament-result-item">([^<]*)</g)).map((x) => limpiar(x[1])));
      for (const c of cab) {
        if (c[1] === evento.fecha) { res.lugar = c.slice(2).filter(Boolean).join(", "); break; }
      }
    }
  }

  // 2) Finales de torneos por eliminatoria: los finalistas son los ganadores de las semifinales
  if (!res.jugadores.length && /final/i.test(original) && !/semifinal/i.test(original)) {
    const ganadores = Array.from(html.matchAll(/tournament-result-item">([^<]+)<\/span><span class="tournament-result-item"><a href="[^"]*_sf_\d+"/g))
      .map((x) => nombreJugador(x[1]));
    if (ganadores.length === 2) res.jugadores = ganadores;
  }

  // 3) Copas por eliminación (Nongshim...): fila con la misma fecha
  if (!res.jugadores.length && /knockout_date/.test(html)) {
    const filas = html.split(/<li class="table-row[^"]*">/).slice(1);
    for (const f of filas) {
      const fecha = (f.match(/knockout_date[^>]*>\s*([\d-]+)\s*</) || [])[1];
      if (fecha !== evento.fecha) continue;
      const js = Array.from(f.matchAll(/knockout_player[^>]*>([\s\S]*?)<\/div>/g)).map((x) => nombreJugador(x[1]));
      res.jugadores = js.filter(Boolean);
      break;
    }
  }
  return res;
}

// Fases de las copas por eliminación (Nongshim...), anunciadas en la ficha aunque el
// calendario mensual aún no las tenga: "3rd stage; Shanghai (China) at 2027-02-22~26"
function fasesK2ss(html, base) {
  const eventos = [];
  const re = /note-description-history">\s*(\d+)(?:st|nd|rd|th) stage;\s*([^<]*?)\s+at\s+(\d{4})-(\d{2})-(\d{2})(?:~(?:(\d{4})-)?(?:(\d{2})-)?(\d{2}))?\s*</g;
  for (const m of String(html || "").matchAll(re)) {
    const ini = `${m[3]}-${m[4]}-${m[5]}`;
    let fin = null;
    if (m[8]) {
      const mes = m[7] || m[4];
      let anio = m[6] || m[3];
      if (!m[6] && m[7] && m[7] < m[4]) anio = String(Number(m[3]) + 1); // p. ej. 2026-12-28~01-03
      fin = `${anio}-${mes}-${m[8]}`;
    }
    eventos.push({
      region: base.region,
      torneo: base.torneo,
      ronda: `${m[1]}.ª fase`,
      jugadores: [],
      fecha: ini,
      fecha_fin: fin && fin !== ini ? fin : null,
      hora_utc: null,
      lugar: limpiar(m[2]),
      enlace: base.enlace,
      fuente: "k2ss",
    });
  }
  return eventos;
}

// Todo lo que una ficha anuncia para el futuro, aunque el calendario mensual aún no lo tenga:
//  - fases de copas por eliminación ("3rd stage; Shanghai (China) at 2027-02-22~26")
//  - partidas por el título con fecha en la cabecera de la tabla "Title match"
//  - partidas de la final de un torneo ("1st round ... 11-24" en la columna Final)
function futurosK2ss(html, base, hoy) {
  if (!html) return [];
  const pad = (n) => String(n).padStart(2, "0");
  const ev = (ronda, fecha, extra) => Object.assign({
    region: base.region, torneo: base.torneo, ronda, jugadores: [], fecha, fecha_fin: null,
    hora_utc: null, lugar: "", enlace: base.enlace, fuente: "k2ss", _ficha: base._ficha,
  }, extra || {});
  const lista = fasesK2ss(html, base).map((f) => Object.assign(f, { _ficha: base._ficha, _fase: true }));

  // Partidas por el título
  const i = html.indexOf("Title match</h3>");
  if (i >= 0) {
    const resto = html.slice(i);
    const j = resto.search(/<\/TABLE>/i);
    const tabla = j > 0 ? resto.slice(0, j) : resto;
    const cab = tabla.split(/<TH[^>]*>/i).slice(1).map((c) =>
      Array.from(c.matchAll(/tournament-result-item">([^<]*)</g)).map((x) => limpiar(x[1])));
    for (const c of cab) {
      if (!c[0] || !/^\d{4}-\d{2}-\d{2}$/.test(c[1] || "") || c[1] < hoy) continue;
      const n = (c[0].match(/^(\d+)/) || [])[1];
      const r = jugadoresK2ss(html, { _original: "title match", fecha: c[1] });
      lista.push(ev(n ? `Final por el título, partida ${n}` : "Final por el título", c[1],
        { jugadores: r.jugadores, lugar: c.slice(2).filter(Boolean).join(", ") }));
    }
  }

  // Partidas de la final de un torneo (fechas sin año: se deduce)
  const trozos = html.split('tournament-result match">').slice(1);
  if (trozos.length) {
    const finalistas = jugadoresK2ss(html, { _original: "final", fecha: "" }).jugadores;
    const anio = Number(hoy.slice(0, 4));
    for (const t of trozos) {
      const it = Array.from(t.matchAll(/tournament-result-item">([\s\S]*?)<\/span>/g)).slice(0, 4).map((x) => limpiar(x[1]));
      const md = (it[3] || "").match(/^(\d{2})-(\d{2})$/);
      if (!md || it[2]) continue; // sin fecha o ya jugada (tiene resultado)
      let fecha = `${anio}-${md[1]}-${md[2]}`;
      if (fecha < hoy) {
        const dias = (new Date(hoy) - new Date(fecha)) / 864e5;
        if (dias < 90) continue; // fecha pasada de esta temporada
        fecha = `${anio + 1}-${md[1]}-${md[2]}`;
      }
      const n = (it[0].match(/^(\d+)/) || [])[1];
      lista.push(ev(n ? `Final, partida ${n}` : "Final", fecha, { jugadores: finalistas }));
    }
  }
  return lista.filter((e) => (e.fecha_fin || e.fecha) >= hoy);
}

// ---------------------------------------------------------------------------
// Europa: calendario de la EGF (JSON)
// ---------------------------------------------------------------------------
const PAISES = {
  ES: "España", DE: "Alemania", FR: "Francia", GB: "Reino Unido", IT: "Italia", PT: "Portugal", NL: "Países Bajos",
  BE: "Bélgica", CH: "Suiza", AT: "Austria", CZ: "Chequia", SK: "Eslovaquia", PL: "Polonia", HU: "Hungría",
  RO: "Rumanía", BG: "Bulgaria", RS: "Serbia", HR: "Croacia", SI: "Eslovenia", GR: "Grecia", TR: "Turquía",
  UA: "Ucrania", DK: "Dinamarca", SE: "Suecia", NO: "Noruega", FI: "Finlandia", EE: "Estonia", LV: "Letonia",
  LT: "Lituania", IE: "Irlanda", IL: "Israel", KZ: "Kazajistán", AM: "Armenia", BY: "Bielorrusia", Inet: "Online", INT: "Online",
};

function parseEGF(lista, hoy) {
  const eventos = [];
  for (const e of lista || []) {
    if (!e || !e.start_date || !e.name) continue;
    if (/camp/i.test(e.type || "")) continue;                 // campus de entrenamiento: no son torneos
    if ((e.end_date || e.start_date) < hoy) continue;        // ya terminado
    const pais = PAISES[e.country] || e.country || "";
    eventos.push({
      region: e.country === "ES" ? "espana" : "europa",
      torneo: limpiar(e.name),
      ronda: "",
      jugadores: [],
      fecha: e.start_date,
      fecha_fin: e.end_date && e.end_date !== e.start_date ? e.end_date : null,
      hora_utc: null,
      lugar: [limpiar(e.city), pais].filter(Boolean).join(", "),
      enlace: e.website_link || e.registration_link || "https://www.eurogofed.org/calendar/",
      fuente: "egf",
    });
  }
  return eventos;
}

// Calendario mundial de la EGF (HTML): torneos amateur internacionales
function parseEGFMundial(html, hoy) {
  const eventos = [];
  const filas = String(html || "").split(/<tr[^>]*>/i).slice(1);
  for (const f of filas) {
    const celdas = Array.from(f.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((m) => m[1]);
    const texto = celdas.map(limpiar);
    const fechas = texto.join(" ").match(/(\d{2})\.(\d{2})\.(\d{4})/g);
    if (!fechas || celdas.length < 3) continue;
    const iso = (d) => d.replace(/(\d{2})\.(\d{2})\.(\d{4})/, "$3-$2-$1");
    const ini = iso(fechas[0]), fin = iso(fechas[1] || fechas[0]);
    if (fin < hoy) continue;
    const ultima = celdas[celdas.length - 1];
    const enlace = (ultima.match(/href="([^"]+)"/) || [])[1] || "https://www.eurogofed.org/calendar/world.html";
    const nombre = limpiar(ultima);
    const lugar = texto.find((t) => /,/.test(t) && !/\d{2}\.\d{2}\.\d{4}/.test(t)) || "";
    if (!nombre) continue;
    eventos.push({
      region: "mundial", torneo: nombre, ronda: "", jugadores: [], fecha: ini,
      fecha_fin: fin !== ini ? fin : null, hora_utc: null, lugar, enlace, fuente: "egf",
    });
  }
  return eventos;
}

// ---------------------------------------------------------------------------
// Norteamérica: calendario de la AGA (ClubExpress)
// ---------------------------------------------------------------------------
const AGA = "https://usgo.org";

// IDs de eventos que aparecen en una página del calendario
function idsAGA(html) {
  return Array.from(new Set(Array.from(String(html || "").matchAll(/item_id=(\d+)/g)).map((m) => m[1])));
}

// Datos que trae la propia rejilla del calendario: <a href='...item_id=ID' ... title='Saturday, December 5, 2026, 9:30 AM until 5:00 PM ...'> Nombre</a>
const MESES_EN = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const MESES_ES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
function fechasTexto(t) {
  const f = [];
  const pad = (n) => String(n).padStart(2, "0");
  for (const m of String(t).matchAll(/([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})/g)) {
    const mes = MESES_EN[m[1].toLowerCase()];
    if (mes) f.push(`${m[3]}-${pad(mes)}-${pad(m[2])}`);
  }
  for (const m of String(t).matchAll(/(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})/gi)) {
    const mes = MESES_ES[m[2].toLowerCase()];
    if (mes) f.push(`${m[3]}-${pad(mes)}-${pad(m[1])}`);
  }
  return f;
}
function rejillaAGA(html) {
  const mapa = {};
  const re = /<a href=['"][^'"]*item_id=(\d+)['"][^>]*title=['"]([^'"]*)['"][^>]*>\s*([^<]+)<\/a>/g;
  for (const m of String(html || "").matchAll(re)) {
    const primera = limpiar(m[2].split(/\r?\n/)[0]);
    const f = fechasTexto(primera);
    if (!f.length) continue;
    mapa[m[1]] = { titulo: limpiar(m[3]), fecha: f[0], fecha_fin: f[1] && f[1] !== f[0] ? f[1] : null };
  }
  return mapa;
}
function eventoRejillaAGA(info, id) {
  if (!info || !esTorneoAGA(info.titulo)) return null;
  return {
    region: "norteamerica", torneo: info.titulo, ronda: "", jugadores: [],
    fecha: info.fecha, fecha_fin: info.fecha_fin, hora_utc: null, lugar: "",
    enlace: `${AGA}/content.aspx?page_id=4002&club_id=454497&item_id=${id}`, fuente: "aga",
  };
}

// Solo torneos (no clases, reuniones, retransmisiones ni el "Self-Pair" mensual)
function esTorneoAGA(titulo) {
  if (/self-pair|board meeting|class|workshop|lesson|learn go|meetup|live ?stream|stream|lecture|teaching|social/i.test(titulo)) return false;
  return /tournament|open|cup|championship|congress|series|league|qualif|proqual|redmond|cotsen|masters|torneo/i.test(titulo);
}

// Archivo .ics de un evento -> evento del calendario
function parseVcalAGA(ics, id) {
  const t = String(ics || "").replace(/\r?\n[ \t]/g, ""); // une líneas partidas
  const campo = (k) => ((t.match(new RegExp("^" + k + "(?:;[^:]*)?:(.*)$", "m")) || [])[1] || "").trim();
  const titulo = campo("SUMMARY").replace(/\\,/g, ",");
  if (!titulo || !esTorneoAGA(titulo)) return null;
  const ini = campo("DTSTART"), fin = campo("DTEND");
  const aIso = (v) => {
    const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
    if (!m) return null;
    return { fecha: `${m[1]}-${m[2]}-${m[3]}`, utc: m[4] && m[7] ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : null };
  };
  const a = aIso(ini), b = aIso(fin);
  if (!a) return null;
  let fechaFin = b ? b.fecha : null;
  if (b && b.utc) fechaFin = new Date(b.utc).toISOString().slice(0, 10);
  return {
    region: "norteamerica",
    torneo: titulo,
    ronda: "",
    jugadores: [],
    fecha: a.fecha, // con hora oficial, el navegador del lector la muestra en su zona horaria
    fecha_fin: fechaFin && fechaFin !== a.fecha ? fechaFin : null,
    hora_utc: a.utc,
    lugar: campo("LOCATION").replace(/\\,/g, ",").replace(/\s+/g, " "),
    enlace: `${AGA}/content.aspx?page_id=4002&club_id=454497&item_id=${id}`,
    fuente: "aga",
  };
}

if (typeof module !== "undefined") {
  module.exports = {
    limpiar, nombreJugador, traducirRonda, separarNombreK2ss, parseK2ssMes, jugadoresK2ss, fasesK2ss, futurosK2ss,
    parseEGF, parseEGFMundial, idsAGA, esTorneoAGA, parseVcalAGA, rejillaAGA, eventoRejillaAGA, fechasTexto, K2SS, AGA,
  };
}
