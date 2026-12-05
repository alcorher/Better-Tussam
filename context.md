# Contexto del proyecto Better TUSSAM

## Idea

App web personal para consultar el transporte urbano de Sevilla desde el móvil. La marca de la interfaz es Better TUSSAM. El diseño toma como referencia las pantallas HTML de Stitch y el sistema visual `tussam_seville_design_system.md`: tema oscuro, acento rojo TUSSAM, tipografía legible y tiempos de llegada destacados.

La interfaz está implementada como una SPA ligera con HTML, CSS y JavaScript nativo. Cada pantalla vive en su propio fragmento HTML dentro de `screens/`; `bootstrap.js` los carga y luego inicia el estado compartido y los servicios de `app.js`. No usa un framework ni necesita un paso de compilación local. Para Vercel se usa un script pequeño que prepara los archivos estáticos. El repositorio no incluye los HTML de referencia ni el sistema visual porque no se ha verificado su licencia de redistribución.

## Qué hay implementado

- **Inicio:** paradas cercanas al centro de Sevilla, ubicación del usuario, accesos a favoritos y botones destacados para abrir el mapa o buscar líneas. La navegación vuelve a activar la pantalla de inicio y mantiene contenido útil aunque la API no conecte.
- **Buscar:** búsqueda y filtro accesibles de líneas y paradas, con carga progresiva de más resultados; permite abrir el recorrido de una línea. La ficha de línea distingue ida y vuelta, lista las paradas de cada sentido y ofrece un mapa en vivo con buses localizados.
- **Detalle de parada:** dirección, estimaciones de llegada, estado de disponibilidad y opción de marcar como favorita. Los tiempos se vuelven a consultar automáticamente cada 30 segundos mientras la pantalla está abierta; el temporizador se detiene al salir.
- **Mapa:** selector filtrable con líneas seleccionadas arriba, contador y botón para limpiar. Cada línea consulta su geometría oficial en `TUSSAM_Lineas` de ArcGIS; los dos sentidos se dibujan con trazo continuo y colores distintos. Se muestran las paradas de API-TUSSAM y sus marcadores abren las llegadas. Si GIS no devuelve geometría, no se inventan conexiones entre paradas. Al quitar una línea también se eliminan sus buses, incluso si la petición estaba en curso.
- **Posiciones de buses:** el mapa y la ficha de línea consultan por una pasarela local el feed interno de TUSSAM. Lee `result[]`, convierte `latitudE6`/`longitudE6` a grados decimales y actualiza los vehículos cada 25 segundos. La ficha filtra los buses por sentido y dibuja su ubicación sobre la geometría oficial del recorrido. Si el feed no devuelve posiciones válidas, la interfaz lo comunica sin inventar ubicaciones.
- **Avisos:** informa que la API enlazada no publica un endpoint de incidencias y enlaza directamente al listado oficial de avisos de TUSSAM. Desde esa pestaña se abre la pantalla de créditos.
- **Preferencias locales:** URL de la API, favoritos, datos básicos de las paradas favoritas, tema e identificador de dispositivo se guardan en `localStorage`. Las favoritas siguen visibles al reiniciar la app o cuando la API está temporalmente desconectada.
- **Navegación:** las vistas principales se reflejan en el fragmento de URL y responden a los controles atrás/adelante del navegador. La marca lleva a Inicio.
- **Estados de error:** la app señala si no conecta con la API o si TUSSAM no proporciona llegadas; no inventa tiempos.
- **Tema:** modo oscuro y claro con preferencia guardada en `localStorage`.
- **Favoritas:** vista completa de paradas guardadas, con acceso a llegadas y opción de quitar favoritas.
- **Avisos y créditos:** enlace directo al listado de avisos de TUSSAM y pantalla de créditos accesible desde la pestaña Avisos.
- **PWA:** manifiesto, icono, instalación en navegadores compatibles y caché del shell para abrir la interfaz sin conexión. Los datos en vivo, las teselas y los recursos CDN requieren internet.
- **Accesibilidad:** etiquetas semánticas para mapa y resultados, estado accesible en filtros, foco visible y reducción de animación cuando el sistema lo solicita.
- **Preparación de Vercel:** el repositorio API-TUSSAM está enlazado como submódulo Git público. `vercel.json` define dos servicios FastAPI bajo un mismo despliegue y dominio: `vercel_web.py` sirve el frontend compilado y `vercel_api.py` monta la API bajo `/api`, adapta los proxies de buses/paradas y copia la base de datos a `/tmp`; desactiva el scheduler semanal.

## Archivos

- `index.html`: shell común de la app, navegación y diálogos de configuración/paradas.
- `screens/*.html`: una plantilla HTML por pantalla (Inicio, Buscar, Mapa, Avisos, Favoritas, Créditos y Detalle).
- `bootstrap.js`: carga las pantallas antes de iniciar la app y muestra un estado de error si no puede hacerlo.
- `styles.css`: estilos adaptables para escritorio y móvil.
- `app.js`: estado, navegación, persistencia local, llamadas HTTP, búsqueda, mapa y ubicación.
- `server.py`: servidor estático de desarrollo y proxy local acotado para posiciones de autobuses y paradas por sentido.
- `server.js`: alternativa Node.js para servir la app y los proxies cuando Python no está instalado.
- `manifest.webmanifest`, `service-worker.js` e `icons/tussam.svg`: configuración de instalación y caché del shell PWA.
- `start-project.ps1`: arranca la API con Docker Compose, espera su health check e inicia la app.
- `API-TUSSAM/`: submódulo público del backend FastAPI comunitario; conserva su licencia PolyForm Noncommercial.
- `vercel.json`, `vercel_api.py`, `vercel_web.py`, `scripts/build-vercel-web.mjs`: servicios y adaptación de despliegue para Vercel.
- `README.md`: guía breve para iniciar y conectar el servicio.
- `creditos.md`: fuentes, atribuciones y límites de las licencias externas.
- `LICENSE`: licencia MIT del código original de la aplicación.
- Los HTML de referencia y `tussam_seville_design_system.md` se excluyen de la distribución porque no se ha verificado su licencia de redistribución.

## API utilizada

La app sigue el contrato de [API-TUSSAM](https://github.com/686f6c61/API-TUSSAM), una API REST comunitaria que actúa como proxy de datos TUSSAM. La interfaz usa estos endpoints públicos:

| Endpoint | Uso en la app |
| --- | --- |
| `GET /lineas` | Catálogo de líneas |
| `GET /paradas` | Catálogo de paradas y coordenadas |
| `GET /lineas/{numero}/paradas` | Recorrido de una línea |
| `GET /cercanas` | Paradas y tiempos alrededor de la ubicación |
| `GET /paradas/{codigo}/tiempos` | Llegadas de una parada seleccionada |

La web oficial [Red de Líneas TUSSAM](https://reddelineas.tussam.es/) es una aplicación dinámica con mapa Esri. Su capa pública [TUSSAM_Lineas](https://services7.arcgis.com/jj1NqXxfLjbkZQH0/ArcGIS/rest/services/transporte_WFL1/FeatureServer/0) publica geometrías y atributos como `LabelLinea`, `Color`, `NombreLine`, `DestinoRut` y `Ruta`. La app usa la capa para completar nombres/colores y dibujar los trazados por sentido. El catálogo de líneas activas, paradas ordenadas y tiempos siguen usando API-TUSSAM, y el endpoint de vehículos sigue siendo el feed de TUSSAM ya documentado abajo. La capa geográfica no publica los horarios activos que el buscador oficial muestra al lado de cada línea.

El mapa consulta las geometrías completas de línea y sentido en la capa pública [TUSSAM_Lineas](https://services7.arcgis.com/jj1NqXxfLjbkZQH0/ArcGIS/rest/services/transporte_WFL1/FeatureServer/0). Agrupa los trazados por destino, usa el color oficial para un sentido y un color contrastante para el otro, con líneas continuas en ambos. En la ficha se consultan las paradas activas para cada sentido con `nodosLinea/{linea}/{sentido}/{fecha}`; la pasarela local es `/proxy/nodos-linea/{linea}/{1|2}`. El color de los buses se asigna a partir del sentido informado en el feed y la correspondencia del destino en GIS. Si GIS no responde o no publica geometría para una línea, el mapa conserva las paradas y explica que no puede mostrar el trazado; no une paradas con segmentos aproximados.

Para vehículos, `server.py` consulta `https://reddelineas.tussam.es/api/infotus-ui/buses/{linea}` y entrega el JSON al navegador desde el mismo origen. La respuesta contiene los buses en `result`, con `latitudE6` y `longitudE6` en grados multiplicados por un millón. Para paradas por sentido usa `https://reddelineas.tussam.es/API/infotus-ui/nodosLinea/{linea}/{sentido}/{fecha}`. Son endpoints internos de TUSSAM, no APIs oficiales documentadas para terceros; pueden cambiar, fallar o devolver listas vacías. Los marcadores solo aparecen con posiciones recibidas, nunca se calculan a partir de los tiempos de llegada.

La URL inicial es `http://localhost:8081` en local y `/api` cuando se abre bajo HTTPS en producción. Se puede cambiar en los ajustes de la app. Las llamadas llevan una cabecera `X-Device-ID` para que la API aplique su límite por dispositivo. Solo se hacen peticiones de lectura; no se guarda una clave de sincronización.

En Vercel, la API de TUSSAM bloquea con `403` las solicitudes de tiempo real que llegan desde las IP de centro de datos. `cloudflare-worker/` contiene una pasarela Worker de solo lectura para los endpoints TUSSAM usados por la app. Para habilitar llegadas, buses y nodos de recorrido en producción, despliega el Worker y define `TUSSAM_EDGE_API` en el proyecto Vercel con la URL `workers.dev`, luego vuelve a desplegar. La ficha de línea usa de respaldo `GET /lineas/{numero}/paradas`, agrupando los registros locales por `sentido` y `orden`, para que la lista de paradas siga apareciendo incluso si `nodosLinea` no responde.

La API enlazada está incluida en `API-TUSSAM/` como submódulo, por lo que su versión desplegada queda fijada al commit señalado por el repositorio de la app. Su licencia es PolyForm Noncommercial 1.0.0; revisar las condiciones del repositorio antes de distribuir o usar comercialmente ese servicio.

## Cómo ejecutar la app

Desde PowerShell, abre la carpeta que contiene `index.html` y ejecuta este script para levantar la API y la app. Añade `-RebuildApi` si cambió el código del backend:

```powershell
.\start-project.ps1
.\start-project.ps1 -RebuildApi
```

Abre `http://localhost:5173`. El script requiere Docker Desktop, Node.js y el submódulo `API-TUSSAM/`; también genera una clave local si el backend no tiene `.env`. Si Python está instalado, `python server.py` inicia únicamente el servidor web y sus pasarelas. `python -m http.server 5173` sirve solo archivos estáticos y no habilita posiciones de vehículos. Abrir el HTML directamente puede impedir las peticiones del navegador a las API.

## Cómo ejecutar la API local

Sigue primero las instrucciones actualizadas del repositorio API-TUSSAM. El flujo previsto por ese proyecto es clonar su repositorio, definir `SYNC_API_KEY` y levantar Docker Compose. En PowerShell, desde la carpeta del backend:

```powershell
$env:SYNC_API_KEY = [guid]::NewGuid().ToString('N')
docker compose up -d
```

Comprueba `http://localhost:8081/health`. Después abre la app en `http://localhost:5173`; si hace falta, introduce `http://localhost:8081` en sus ajustes. Si usas otro host/origen, configura `CORS_ORIGINS` en el backend para permitir el origen de la app. La clave de sincronización solo pertenece al backend: no la pegues en el navegador.

## Qué falta o conviene abordar después

1. **Verificación integral:** comprobar en navegador y dispositivos que las capas múltiples, los colores por sentido y los marcadores GPS se corresponden visualmente. El feed de posiciones es interno y puede variar.
2. **Despliegue Vercel:** subir los cambios a GitHub, importar el repositorio con soporte de submódulos y comprobar el build de ambos servicios y sus rutas compartidas. Services está en beta; confirmar su disponibilidad en la cuenta.
3. **Datos de servicio:** integrar incidencias solo si TUSSAM o una fuente fiable ofrece un endpoint utilizable. Hasta entonces, mantener explícito que los avisos no están disponibles en esta API.
4. **PWA y accesibilidad:** el shell ya se instala y abre sin conexión; completar una revisión con lector de pantalla y pruebas en móviles. Los servicios, el mapa y las fuentes externas no están disponibles sin internet.
5. **Mapa y privacidad:** valorar agrupación de marcadores y explicar/confirmar el uso de ubicación al usuario antes de publicarla. Supervisar los cambios de la capa GIS y del endpoint privado de vehículos.
6. **Mantenimiento del catálogo:** comprobar cómo refrescar datos de líneas y paradas y mostrar su fecha de actualización.

## Dependencias externas

- Leaflet 1.9.4 y teselas de OpenStreetMap para el mapa.
- Google Fonts para Plus Jakarta Sans, JetBrains Mono y Material Symbols.
- API-TUSSAM para catálogo, recorridos y tiempos.
- Vercel Services, FastAPI Runtime y Git submodules para el despliegue opcional todo-en-uno.

Si una dependencia externa no carga, las funciones que dependen de ella pueden quedar limitadas. La interfaz no incorpora todavía los recursos del mapa ni las fuentes de forma local.
