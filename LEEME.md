# Calendario de torneos de Go · El Cercado

Este proyecto recoge cada día los próximos torneos de Go y los publica en un archivo (`docs/torneos.json`) que lee el calendario del blog.

**De dónde salen los datos**

| Zona | Fuente | Qué da |
|---|---|---|
| Japón, Corea, China, Taiwán y torneos mundiales | [Go to Everyone!](https://gotoeveryone.k2ss.info/schedules/) | Torneo, ronda, fecha, jugadores (en finales y partidas por el título) y lugar |
| Europa y España | [Calendario de la EGF](https://www.eurogofed.org/calendar/) | Torneo, fechas, ciudad y web del torneo |
| Norteamérica | [Calendario de la AGA](https://www.usgo.org/content.aspx?page_id=4001&club_id=454497) | Torneo, fecha **y hora oficial**, lugar |

Cualquier torneo nuevo que aparezca en esas fuentes entra solo en el calendario.

---

## Puesta en marcha (una sola vez, unos 15 minutos)

### 1. Crea la cuenta y el repositorio
1. Crea una cuenta gratuita en [github.com](https://github.com).
2. Arriba a la derecha pulsa **+ → New repository**.
3. Nombre: `calendario-go`. Márcalo como **Public** (hace falta para publicar el archivo gratis). Pulsa **Create repository**.

### 2. Sube los archivos
1. En el repositorio vacío, pulsa **uploading an existing file**.
2. Arrastra **el contenido** de esta carpeta: `scripts`, `torneos-manuales.json`, `enlaces-oficiales.json`, `LEEME.md` y `calendario-hostinger.html`. Pulsa **Commit changes**.
3. La carpeta `.github` suele estar oculta en el ordenador, así que créala a mano:
   **Add file → Create new file**, escribe como nombre `.github/workflows/actualizar.yml`, pega dentro el contenido del archivo `actualizar.yml` que te he dado y pulsa **Commit changes**.

### 3. Ejecuta la primera actualización
1. Ve a la pestaña **Actions**. Si te lo pide, pulsa el botón para activar los workflows.
2. A la izquierda elige **Actualizar calendario de torneos** y pulsa **Run workflow → Run workflow**.
3. Espera uno o dos minutos hasta que salga el círculo verde. Ahora debe existir `docs/torneos.json` en el repositorio.
   - Si sale una cruz roja en el paso *Guardar cambios*: **Settings → Actions → General → Workflow permissions → Read and write permissions → Save**, y vuelve a ejecutarlo.

### 4. Publica el archivo
1. **Settings → Pages**.
2. En *Build and deployment*: Source **Deploy from a branch**, Branch **main**, carpeta **/docs**. Pulsa **Save**.
3. En un par de minutos el archivo estará en:
   `https://TU-USUARIO.github.io/calendario-go/torneos.json`
   (cambia `TU-USUARIO` por tu nombre de usuario de GitHub). Ábrelo en el navegador para comprobarlo.

### 5. Pon el calendario en tu blog
1. Abre `calendario-hostinger.html`, cambia `TU-USUARIO` por tu usuario en la primera línea y copia todo.
2. En Hostinger, en la página donde quieras el calendario, añade un elemento **Insertar código**, pega el código y publica.
3. Como con tus tableros, en el editor se ve vacío: compruébalo en la web publicada.

A partir de aquí se actualiza solo todos los días a las 05:17 UTC.

---

## Uso diario (opcional)

- **Añadir un torneo que no salga en las fuentes** (por ejemplo, un campeonato de España que no esté en la EGF): edita `torneos-manuales.json` en GitHub (icono del lápiz), copia el bloque de ejemplo, cambia los datos y guarda.
- **Usar la web oficial de un torneo en vez de la ficha de la fuente**: edita `enlaces-oficiales.json` y añade `"Nombre exacto del torneo": "https://..."`.
- **Actualizar ya, sin esperar a mañana**: Actions → Actualizar calendario de torneos → Run workflow.

## Cosas a tener en cuenta

- **Horas**: solo la AGA publica hora oficial; esas se muestran en la hora local de cada lector. El resto aparece solo con la fecha.
- **Jugadores**: aparecen en partidas por el título, finales y copas por eliminación (Nongshim…) cuando la fuente ya los conoce. En rondas previas y torneos abiertos amateur no hay jugadores.
- **Fuentes**: los datos de Asia son de *Go to Everyone!*, una web personal. El calendario la cita y enlaza siempre. Es buena idea avisar a su autor (en su web hay un apartado *Contact*) de que usas su calendario.
- **Si una fuente falla un día**, se conservan los torneos que tenía del día anterior.
- GitHub pausa las tareas programadas de un repositorio sin actividad durante 60 días. Como el calendario cambia casi a diario, no debería pasar; si pasa, GitHub te avisa por correo y basta con volver a activarlo en **Actions**.
