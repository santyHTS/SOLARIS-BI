# Estilo SOLARIS en SOLARIS BI

Fuente: `Docs/guia-de-estilos.md`, `wwwroot/css/{tema, cabecera, reporte-parte1…5}.css`, `Views/Shared/_Layout.cshtml` y el logotipo de SOLARIS.

## Dónde está

| Fichero | Qué tiene |
|---|---|
| `estilos/tema-solaris.css` | **Solo colores** (tokens), claro y oscuro |
| `estilos/solaris-piezas.css` | Las piezas, sin ningún color a mano |
| `MarcaSolaris.tsx` | El logotipo (el trazado original) |

**Cambia la paleta pedida antes:** SOLARIS usa grises azulados y las series naranja, azul `#4170d8`, verde, rojo y lila, así que estas hojas sustituyen a Boosted.
Para volver a Boosted, quitar las dos hojas en `main.tsx` (se mantiene la nueva distribución).

## Replicado

- ~~Cabecera de cristal de 72 px y pestañas en pastillas~~: sustituidas el 01/12/2026 por un **marco de programa** (barra de título de 44 px con la línea naranja y carril de iconos a la izquierda). Ver [paso-C-marco-y-hoja.md](paso-C-marco-y-hoja.md).
- Página de visuales: **panel de filtros** a la derecha (las segmentaciones), junto al de datos, y configuración a la izquierda; los tres se pliegan a una franja vertical. Por defecto, **tira de indicadores** arriba (las tarjetas KPI) y gráficas de **dos en dos**, con tamaño y posición libres sobre una rejilla.
- **Portal de áreas** y página de módulos de cada área.
- Tarjetas con radio de 16 px, elevación neutra y cabecera separada; indicadores con filo superior naranja y realce.
- Tablas con encabezado naranja pastel en mayúsculas, filas de 12,5 px y total con regla superior.
- Semáforo en los pasteles de Excel; colores de series y modo oscuro gris azulado.
- Área suave bajo la línea y etiquetas con halo; entrada con el logotipo y botón naranja → ascua.
- Segoe UI Variable, sin fuentes ni librerías de CDN; se respeta «reducir movimiento».

## No replicado

- Sin color por marca: todo va en el naranja del acento.
- Los logotipos de las marcas del portal (cada área admite el que suba el administrador); el acceso con el sol grande y su animación.
- Movimiento entre páginas, cifras que cuentan, cambio de tema en círculo.
- Índice flotante, modo presentación y silueta de carga.
- Filtros en cascada (aquí son desplegables y listas con casillas independientes).
- Mapa de calor interpolado: aquí son seis tonos.

No se pudo comparar lado a lado: SOLARIS necesita BigQuery y su base de usuarios para arrancar, así que la réplica sale de sus hojas de estilo y su guía.
