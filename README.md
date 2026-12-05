# Better TUSSAM

App web adaptable e instalable para consultar TUSSAM en Sevilla. Incluye inicio con accesos rápidos, paradas cercanas y favoritas, búsqueda paginada de líneas y paradas, llegadas, mapa multicapa, enlaces a avisos oficiales, créditos y temas claro/oscuro.

La interfaz está organizada por pantallas independientes en `screens/`. `bootstrap.js` las carga antes de iniciar la lógica compartida de `app.js`; no hace falta instalar dependencias ni compilar.

## Iniciar la app

Para arrancar la app y la API local juntas, abre PowerShell en esta carpeta y ejecuta:

```powershell
.\start-project.ps1
```

El script comprueba los archivos de la PWA, inicia Docker Desktop si está cerrado, levanta API-TUSSAM con Docker Compose y sirve la app en `http://localhost:5173`, incluida la pasarela local de posiciones. Requiere Docker Desktop y Node.js. El repositorio API-TUSSAM se incluye como submódulo en `API-TUSSAM/`; si Python está instalado, también puedes ejecutar `python server.py` para iniciar solo la app y su pasarela.

Si también cambió el código del backend, ejecuta `.\start-project.ps1 -RebuildApi`. Pulsa `Ctrl+C` para detener el servidor web. La API seguirá ejecutándose; para detenerla, ejecuta `docker compose down` desde la carpeta API-TUSSAM.

## Conectar datos TUSSAM

La app usa los endpoints públicos documentados en [API-TUSSAM](https://github.com/686f6c61/API-TUSSAM):

- `GET /lineas` y `GET /paradas` para el catálogo.
- `GET /lineas/{numero}/paradas` para consultar el recorrido.
- `GET /cercanas` para paradas y llegadas alrededor de la ubicación.
- `GET /paradas/{codigo}/tiempos` para las próximas llegadas.

El trazado del mapa y sus sentidos se cargan desde las geometrías de la capa pública [TUSSAM_Lineas](https://services7.arcgis.com/jj1NqXxfLjbkZQH0/ArcGIS/rest/services/transporte_WFL1/FeatureServer/0), que también aporta el color oficial. Al entrar en una línea se puede alternar entre ida y vuelta; las paradas por sentido se consultan en el endpoint interno `nodosLinea` de TUSSAM y el mapa dibuja la geometría correspondiente. Si la capa geográfica no responde o no tiene geometría, la interfaz indica la limitación en vez de unir paradas con conexiones aproximadas.

La web oficial [Red de Líneas TUSSAM](https://reddelineas.tussam.es/) usa la misma capa geográfica. El catálogo activo, las paradas ordenadas y las llegadas siguen viniendo de API-TUSSAM. Los horarios de actividad del buscador oficial no están en esta capa.

En el mapa se pueden seleccionar varias líneas a la vez con el selector filtrable. Se muestran sus recorridos oficiales, sus paradas y las posiciones que comunica el feed. El icono del bus adopta el color del trazado que corresponde a su sentido; los sentidos se identifican con el dato de sentido del feed y el identificador de ruta GIS cuando está disponible. Si el bus no informa un sentido reconocible, se usa el color principal de la línea. Al quitar una selección se retiran sus buses y paradas; al quitar todas, vuelve a mostrarse el catálogo general. Desde la ficha de una línea se puede abrir directamente su capa de paradas y autobuses.

La posición de los autobuses se consulta a través de `server.py`, que actúa como proxy limitado para el endpoint interno `reddelineas.tussam.es/api/infotus-ui/buses/{linea}`. La respuesta devuelve vehículos dentro de `result` y sus coordenadas en `latitudE6`/`longitudE6` (grados × 1.000.000); la app las convierte a grados decimales para situar cada bus. Este endpoint no está documentado oficialmente y puede cambiar o dejar de responder. Las líneas seleccionadas se actualizan cada 25 segundos mientras se muestra el mapa.

La API enlazada es un proyecto independiente y no ofrece una instancia pública de producción en su documentación. Para usar tiempos reales, inicia esa API localmente siguiendo sus instrucciones. Por defecto la app intenta conectar con `http://localhost:8081`; también puedes cambiar la URL desde el botón de ajustes dentro de la app.

Si sirves la app desde otro origen, configura `CORS_ORIGINS` en la API para permitirlo. La app solo hace llamadas de lectura y envía un identificador de dispositivo aleatorio para respetar el límite de peticiones. No guarda claves de sincronización.

## Desplegar app y API juntas en Vercel

El proyecto incluye una configuración de Vercel Services para servir la web en `/`, la API-TUSSAM en `/api` y sus proxies de buses y paradas por sentido bajo el mismo dominio. Tanto la web estática como la API están montadas como servicios FastAPI; el primero entrega el frontend compilado y el segundo expone los datos. El código de la API se incorpora como submódulo público; al importar el proyecto en Vercel, activa la descarga de submódulos si la opción aparece. Vercel Services está en beta y debe estar disponible para el equipo/cuenta.

1. Sube a GitHub los cambios de esta app, incluido `.gitmodules` y el enlace al submódulo `API-TUSSAM`.
2. En Vercel, importa `alcorher/Better-Tussam` como un proyecto y deja la raíz del proyecto en la carpeta que contiene este `README.md` y `vercel.json`.
3. Usa el modo de configuración de Services detectado desde `vercel.json`; no definas un comando de build global que sustituya los comandos de cada servicio.
4. Despliega. La app selecciona `/api` automáticamente en HTTPS. En local conserva `http://localhost:8081`.

La función FastAPI prepara una copia de la base precargada dentro de `/tmp` porque el filesystem del runtime de Vercel es de solo lectura. La caché SQLite de llegadas es temporal y local a cada instancia; el sincronizador semanal queda desactivado en Vercel. El catálogo publicado es el incluido en el submódulo. Para refrescarlo, actualiza el submódulo y vuelve a desplegar. No configures una clave de sync ni ejecutes endpoints `/sync/*` en este despliegue efímero.

**Datos en tiempo real en Vercel:** las funciones de Vercel reciben un `403` de la API de TUSSAM desde sus IP de centro de datos. Por eso las llegadas y las posiciones no se pueden obtener directamente desde el despliegue. El proyecto incluye `cloudflare-worker/` como pasarela limitada para esos endpoints; despliega ese Worker gratis con `npx wrangler login` y `npx wrangler deploy` desde esa carpeta y configura en Vercel la variable de entorno `TUSSAM_EDGE_API` con su URL `https://…workers.dev`. Después vuelve a desplegar Better TUSSAM. El Worker solo reenvía endpoints de lectura de líneas, paradas, llegadas y autobuses a TUSSAM; no es un proxy abierto. Mientras el Worker no esté desplegado/configurado, el catálogo por sentido de la base local sigue disponible, pero los datos en vivo pueden fallar.

El alojamiento gratuito de Vercel Hobby es para uso personal/no comercial. La API-TUSSAM también tiene licencia PolyForm Noncommercial 1.0.0, así que este despliegue debe mantenerse dentro de ese uso.

## Límites de los datos

- Si la API o TUSSAM no responden, la app indica el error y no inventa tiempos de llegada.
- En el detalle de una parada, las llegadas se actualizan automáticamente cada 30 segundos mientras esa pantalla permanece abierta.
- Las paradas favoritas y sus datos básicos se conservan en este dispositivo para seguir mostrándolas aunque la API no esté disponible.
- La API no documenta un endpoint de avisos; la sección explica este límite y enlaza al sitio oficial de TUSSAM.
- El feed de posiciones de autobús es interno/no oficial y depende del proxy local incluido en `server.py`.
- La ficha de línea consulta el feed de posiciones de TUSSAM cada 25 segundos y muestra en el mapa los vehículos con ubicación y sentido reconocibles. Si el servicio no devuelve vehículos o no responde, se indica en la ficha.
- Ida/vuelta y sus paradas usan también el endpoint interno de TUSSAM `nodosLinea`, servido por `/proxy/nodos-linea/{linea}/{1|2}`.
- Para que los proxies funcionen hay que iniciar `python server.py` o `node server.js`; un servidor estático simple no ofrece `/proxy/buses/{linea}` ni `/proxy/nodos-linea/{linea}/{sentido}`.
- En Vercel, `vercel_api.py` ofrece esos mismos proxies bajo `/api/proxy/...` y monta API-TUSSAM bajo `/api`. El backend desactiva la sincronización programada y copia el SQLite incluido a `/tmp`, que no es persistente entre instancias.
- El mapa usa teselas de OpenStreetMap y Leaflet desde CDN.

La API-TUSSAM declara una licencia PolyForm Noncommercial 1.0.0. Revisa la licencia del repositorio antes de redistribuir o usar comercialmente ese servicio.

## Instalación y modo sin conexión

En un navegador compatible y con la app servida por HTTP/HTTPS, usa **Instalar app** en Inicio cuando aparezca o el menú de instalación del navegador. La app almacena su interfaz básica para abrir la carcasa sin conexión; el catálogo, las llegadas, los avisos externos, las teselas del mapa y las posiciones de bus necesitan conectividad. El mapa y las fuentes de terceros se cargan desde CDN, así que pueden no aparecer offline.

## Licencia y créditos

El código original de esta aplicación se distribuye bajo la licencia [MIT](LICENSE). Esta licencia no cubre marcas ni datos de TUSSAM, el software de API-TUSSAM, los datos de OpenStreetMap ni las bibliotecas, fuentes o servicios externos. Consulta [créditos y licencias](creditos.md) para sus atribuciones y condiciones.

Los diseños HTML de referencia y el documento de sistema visual no se incluyen en este repositorio porque sus créditos no identifican una licencia de redistribución verificable. Esta aplicación es independiente y no está afiliada a TUSSAM.
