# Créditos y licencias

Este documento distingue el código de esta aplicación de las bibliotecas, datos y servicios externos que utiliza. Una licencia para el código propio no concede derechos sobre marcas, datos, mapas, servicios o materiales de terceros.

## Fuentes y créditos

| Elemento | Uso en la app | Fuente y crédito/licencia conocida |
| --- | --- | --- |
| API-TUSSAM | Catálogo de líneas y paradas, recorridos, paradas cercanas y tiempos de llegada. | [686f6c61/API-TUSSAM](https://github.com/686f6c61/API-TUSSAM). Su software se publica bajo [PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0): uso, modificación y redistribución no comerciales, según el texto de la licencia. La app consume la API; no incluye el código fuente del backend. |
| TUSSAM / Red de Líneas | Geometrías y colores oficiales de líneas mediante la capa GIS; posiciones de buses mediante el endpoint interno utilizado por el proxy local. | [Red de Líneas TUSSAM](https://reddelineas.tussam.es/) y [capa ArcGIS `TUSSAM_Lineas`](https://services7.arcgis.com/jj1NqXxfLjbkZQH0/ArcGIS/rest/services/transporte_WFL1/FeatureServer/0). El feed de buses no es una API oficial documentada para terceros. No se ha identificado en la capa GIS una licencia abierta explícita para reutilizar sus datos; atribuir la fuente no sustituye obtener permiso cuando corresponda. TUSSAM, sus logotipos y su identidad visual pertenecen a sus titulares; esta app no implica patrocinio ni afiliación. |
| OpenStreetMap | Cartografía base mostrada con Leaflet. | [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Los datos se ofrecen bajo [ODbL](https://opendatacommons.org/licenses/odbl/); conservar visible la atribución que muestra Leaflet y cumplir la política del servidor de teselas usado. |
| Leaflet 1.9.4 | Biblioteca JavaScript para el mapa interactivo. | [Leaflet](https://leafletjs.com/) · [BSD 2-Clause](https://github.com/Leaflet/Leaflet/blob/main/LICENSE). |
| Plus Jakarta Sans | Tipografía de interfaz. | [Google Fonts](https://fonts.google.com/specimen/Plus+Jakarta+Sans) · [SIL Open Font License 1.1](https://github.com/google/fonts/blob/main/ofl/plusjakartasans/OFL.txt). |
| JetBrains Mono | Tipografía monoespaciada para cifras y tiempos. | [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) · [SIL Open Font License 1.1](https://github.com/JetBrains/JetBrainsMono/blob/master/OFL.txt). |
| Material Symbols | Iconos de la interfaz. | [Google Material Symbols](https://developers.google.com/fonts/docs/material_symbols) · [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). |
| Diseños HTML de referencia y sistema visual | Referencia para la estructura y el estilo de la interfaz. | Materiales de diseño presentes en el proyecto. No se declara una licencia independiente porque no consta aquí una licencia verificable de esos archivos. |

## Licencia del código de esta app

El código original de esta aplicación se publica bajo **MIT**; el texto completo está en [`LICENSE`](LICENSE). Esta licencia permite usar, modificar y redistribuir ese código, incluso comercialmente, conservando el aviso de copyright y la licencia.

MIT cubre únicamente el código original de esta app. No cambia la licencia PolyForm Noncommercial del software API-TUSSAM, las condiciones de los datos y servicios de TUSSAM, la ODbL de los datos de OpenStreetMap ni las licencias de las bibliotecas y fuentes. No incluir ni relicenciar contenidos ajenos como si fueran propios.

Los HTML de referencia y el documento `tussam_seville_design_system.md` no se distribuyen en este repositorio: no se ha verificado que sus titulares permitan redistribuirlos.

Si el proyecto solo se va a compartir para uso personal no comercial y se desea restringir también el código propio a ese uso, se puede valorar **PolyForm Noncommercial 1.0.0** para esos archivos originales. La licencia de la API-TUSSAM no se hereda automáticamente a esta app: son proyectos y titulares distintos. Evitar presentarla como una licencia de código abierto aprobada por OSI.

Antes de publicar una versión comercial, confirmar por separado los permisos para los datos y servicios de TUSSAM y las condiciones del proveedor de teselas. La licencia de la API-TUSSAM limita el uso comercial de ese software aunque el código de esta app tenga licencia MIT. Este documento es una guía de atribución, no asesoramiento jurídico.

## Atribución sugerida en la app

Mantener el control de atribución de Leaflet/OpenStreetMap en el mapa. La app incluye un acceso «Créditos y licencias» en Avisos; se puede usar este texto como atribución breve:

> Datos de líneas: TUSSAM / Red de Líneas TUSSAM. Mapa: © OpenStreetMap contributors. Mapa interactivo con Leaflet. Tipografías: Plus Jakarta Sans y JetBrains Mono (SIL OFL 1.1). Iconos: Material Symbols (Apache 2.0). Aplicación independiente, sin afiliación oficial con TUSSAM.
