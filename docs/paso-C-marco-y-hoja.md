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

## Segunda vuelta (01/12/2026): más sitio para el informe

| Antes | Ahora |
|---|---|
| La hoja 16:9 se quedaba en 1280 px como máximo, dentro de una mesa gris | **Por defecto, «Ancho completo (como SOLARIS)»**: el informe usa todo el ancho y crece hacia abajo, sin mesa. Las hojas fijas (16:9, A4…) siguen disponibles y ahora **se escalan al ancho disponible**, filas incluidas (`altoFila` en `hoja.ts`), así que se ven con su proporción real |
| Configuración y Datos ocupaban dos columnas a la izquierda y empujaban el lienzo | **Paneles flotantes**: Configuración a la izquierda y Datos a la derecha, por encima del lienzo y con sombra. Plegados son una pestaña estrecha en su borde. El lienzo no cambia de ancho al abrirlos |
| «Acceso» ocupaba una fila propia bajo la cinta | Está dentro de la cinta, junto a «Historial» |
| Cinta, herramientas y páginas con mucho relleno | Más compactas: el lienzo empieza unos 80 px más arriba |

Con una pantalla de 1880 px y los paneles plegados, el lienzo pasa de unos 1100 px a 1400 px de ancho.

## Tercera vuelta (01/12/2026): colocación libre como Looker y paneles fijos

| Antes | Ahora |
|---|---|
| Paneles flotando encima del lienzo (tapaban lo que se editaba) | **Fijos a cada lado**: Configuración a la izquierda y Datos a la derecha, en su propia columna; el informe queda en medio y nunca se tapa. Siguen plegándose a una pestaña estrecha |
| Al mover un gráfico, los demás se apartaban siempre | Cada página elige su **colocación** en la barra de herramientas: **Automática** (se acomodan solos, como antes) o **Libre** (cada gráfico se queda donde lo sueltes y pueden solaparse) |
| Solo se seleccionaba un gráfico | **Selección múltiple**: Ctrl o Mayús + clic, o arrastrar un recuadro sobre el lienzo vacío. En libre, lo seleccionado se mueve junto (ratón o flechas) |
| — | **Organizar** (barra de herramientas, con algo seleccionado): alinear a izquierda, centro, derecha, arriba, medio y abajo; repartir en horizontal o vertical (3 o más); igualar ancho o alto al primero; **agrupar/desagrupar**; traer al frente / enviar al fondo; quitar (también con Supr). Usarlas pasa la página a libre |
| — | **Grupos**: un clic selecciona el grupo entero y lo mueve junto; un segundo clic dentro del grupo elige solo ese gráfico para configurarlo |
| La sección de medidas era una ficha larga con todo abierto | **Una fila por medida** con su papel, su nombre y **su valor** a la vista. Al desplegarla: resultado, operación en una frase, las partes (numerador, denominador…) como una tabla con su valor y, plegados, la fórmula, la estructura y los campos. Acciones juntas: Editar fórmula · Cambiar por… · Quitar |

Contrato: `formato.colocacion` = `"auto" | "libre"` (por defecto `auto`) y `grupo` (texto de hasta 60) en cada visual. En una página libre, los solapes se conservan al volver a abrirla; el orden de `visuales` es el orden en que se pintan (el último, encima).

Ficheros nuevos: `editor/alinear.ts` (sin interfaz) y su prueba, `editor/BarraOrganizar.tsx`, `estilos/organizar.css`. Cambiados: `LienzoLibre.tsx`, `VistaInforme.tsx`, `informe.ts`, `hoja.ts`, `MedidasDelVisual.tsx`, `VistaPreviaMedida.tsx`, `MarcoVisual.tsx`, `BarraHerramientas.tsx`, `Iconos.tsx` y `ServicioInformes.cs`. Pruebas: 162 de interfaz y 312 de .NET, todas correctas.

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
  "formato": { "tamano": "ajustar|16:9|4:3|a4|carta|personalizado", "orientacion": "horizontal|vertical", "filtros": "izquierda|arriba", "ancho": 1280, "alto": 720 },
  "visuales": [ … ] }
```

Un informe guardado antes no tiene `formato`: se lee como «ancho completo» (`ajustar`) con los filtros a la izquierda. El tono va en `opciones.tono` (−1 = SOLARIS, 0–11 = serie) y `opciones.tonoCifra`.

## Pruebas

- Interfaz: `editor/hoja.test.ts` (6 nuevas: hoja por defecto, orientación, límites, copias sin compartir, clase y lectura del tono). Total 151, todas correctas.
- .NET: `Etapa6Pruebas` con 6 formatos inválidos que se rechazan y uno válido que vuelve igual. Total 309, todas correctas (incluida la arquitectura).

## Límites conocidos

- Si el contenido pasa del alto de una hoja fija, la hoja crece (no se corta); falta marcar dónde acaba al imprimir.
- En colocación libre los gráficos se colocan sobre la rejilla de 60 columnas (unos 20–25 px en pantalla): no hay posición al píxel.
- Los colores de la paleta son los del tema SOLARIS; el editor de temas (duplicar, personalizar, restaurar) es la parte siguiente.
