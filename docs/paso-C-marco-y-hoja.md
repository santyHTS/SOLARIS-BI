# Paso C (1.ª parte): marco de programa, informe en blanco, hoja y tono de tarjeta

Rama `diseno/layout-software-y-hojas`. Hecho por Claude el 01/12/2026; lo que falta del paso C está en [prompt-codex-paso-c.md](prompt-codex-paso-c.md).

## Qué cambia para quien lo usa

| Antes | Ahora |
|---|---|
| Cabecera alta de página web con título centrado y pestañas en pastillas (Inicio, Conexiones, Modelos, Herramientas, Espacios) | **Barra de título fina** (marca, ruta, espacio, tema, salir) y **carril de iconos a la izquierda**, como un programa: Informes, Orígenes, Modelos, Espacios |
| «Herramientas» en el menú | **Fuera del carril por ahora** (`Inicio.tsx` sigue en el proyecto, sin usarse) |
| Para añadir un módulo había que elegir un modelo o traer datos | Opción **«Informe en blanco (sin datos; se traen después)»**: crea el modelo, lo pone en el área y abre su lienzo |
| Sin datos no se veía el lienzo (solo «Empieza obteniendo datos») | **El lienzo se ve siempre**; lo que falta (traer datos, actualizar) va en una franja encima de la hoja |
| El lienzo ocupaba todo el ancho, sin límite | Cada página es una **hoja** sobre una mesa gris: 16:9, 4:3, A4, Carta o personalizada (320–4000 px), **horizontal o vertical** |
| Los filtros siempre en una tarjeta vertical a la izquierda | Por página: **a la izquierda** o **arriba, en fila** |
| Las tarjetas siempre en naranja | **Color de la tarjeta** (sección «Colores»): SOLARIS (predeterminado) o uno de los 12 de la paleta; **el degradado se conserva** y la cifra puede ir en ese color. También en medidor, anillos, columnas y líneas, y texto |

## Dónde está

| Capa | Fichero | Qué hace |
|---|---|---|
| Interfaz · marco | `App.tsx`, `estilos/marco-app.css` (va la última en `main.tsx`) | Barra de título, carril y área de trabajo |
| Interfaz · hoja | `editor/hoja.ts` (sin interfaz), `editor/FormatoPagina.tsx`, `editor/Paginas.tsx`, `editor/informe.ts` | Tamaños, orientación, lectura comprobada y botón «Hoja · ancho × alto» de la barra de páginas |
| Interfaz · lienzo | `editor/VistaInforme.tsx` | Lienzo siempre visible, hoja con proporción, filtros arriba o a la izquierda |
| Interfaz · tono | `visuales/tipos.ts` (`tono`, `tonoCifra`, `CON_TONO`, `claseTono`), `editor/ElegirTono.tsx`, `editor/PanelConfiguracion.tsx`, `visuales/MarcoVisual.tsx` | Opción guardada en el visual; el color sale de `--s-serie-N` con `color-mix` |
| Interfaz · módulo | `portal/DialogoModulo.tsx` | Opción «Informe en blanco» |
| Infraestructura | `Informes/ServicioInformes.cs` | Admite `formato` en la página y lo valida (valores cerrados y lados de 320 a 4000) |

Contrato de la página guardada:

```json
{ "id": "p1", "nombre": "Resumen",
  "formato": { "tamano": "16:9|4:3|a4|carta|personalizado", "orientacion": "horizontal|vertical", "filtros": "izquierda|arriba", "ancho": 1280, "alto": 720 },
  "visuales": [ … ] }
```

Un informe guardado antes no tiene `formato`: se lee como 16:9 horizontal con los filtros a la izquierda. El tono va en `opciones.tono` (−1 = SOLARIS, 0–11 = serie) y `opciones.tonoCifra`.

## Pruebas

- Interfaz: `editor/hoja.test.ts` (6 nuevas: hoja por defecto, orientación, límites, copias sin compartir, clase y lectura del tono). Total 151, todas correctas.
- .NET: `Etapa6Pruebas` con 6 formatos inválidos que se rechazan y uno válido que vuelve igual. Total 309, todas correctas (incluida la arquitectura).

## Límites conocidos

- La hoja se escala al ancho disponible, pero el alto de las filas de la rejilla sigue en 8 px: en una hoja estrecha los visuales se ven más altos en proporción. Si el contenido pasa del alto de la hoja, la hoja crece (no se corta).
- Los colores de la paleta son los del tema SOLARIS; el editor de temas (duplicar, personalizar, restaurar) es la parte siguiente.
