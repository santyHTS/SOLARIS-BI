# Prompt para Codex · SOLARIS BI · Paso C (2.ª parte): temas, estilo por visual y anomalías

> Pégalo entero en Codex. Después pega el «Complemento: estilos predeterminados de SOLARIS» que ya tienes; este prompt lo amplía y manda sobre él si algo choca.

---

## 0. Contexto (léelo antes de tocar nada)

Trabajas en **SOLARIS BI (Solaris Studio)**, un programa de BI privado: .NET 10 (API mínima) + React 19 / Vite / TypeScript, motor DuckDB, EF Core con SQLite. Sirve para **construir informes de SOLARIS** con sus estilos y sus particularidades: tarjetas KPI con filo y degradado naranja, tablas con encabezado naranja pastel, semáforo de Excel, muestra mínima, «cuanto menor, mejor», anillos con umbrales, etc.

- Repositorio local: `C:\Users\cesarfernandova.jcol\SOLARIS-BI\para-subir`
- Rama: **`diseno/layout-software-y-hojas`**. Trabaja en ella. **No hagas push ni subas nada a ningún repositorio.**
- Lee primero: `README.md`, `docs/arquitectura.md`, `docs/estilo-solaris.md` y **`docs/paso-C-marco-y-hoja.md`** (lo que ya está hecho en esta rama).

### Lo que ya está hecho (no lo rehagas; constrúyelo encima)

1. **Marco de programa**: barra de título fina + carril de iconos a la izquierda (`App.tsx`, `estilos/marco-app.css`). «Herramientas» está fuera del carril.
2. **Informe en blanco** desde «Añadir módulo» (`portal/DialogoModulo.tsx`). El lienzo se ve siempre, también sin datos (`editor/VistaInforme.tsx`).
3. **Hoja por página**: tamaño (16:9, 4:3, A4, Carta, personalizado), orientación y filtros a la izquierda o arriba (`editor/hoja.ts`, `editor/FormatoPagina.tsx`; contrato validado en `SolarisBi.Infraestructura/Informes/ServicioInformes.cs`).
4. **Tono por tarjeta** que conserva el degradado (`opciones.tono`/`tonoCifra`, `editor/ElegirTono.tsx`, clases `.tono-N` en `marco-app.css`).

### Reglas que no se negocian

- Clean Architecture por capas: Dominio, Aplicación, Infraestructura, Web, Interfaz. Lo comprueban `pruebas/SolarisBi.Pruebas.Arquitectura`.
- **Ningún fichero de más de 800 líneas.** Si uno se acerca, pártelo.
- **Sin CDN** ni librerías nuevas de interfaz: React y SVG propios.
- **Ningún color escrito a mano** fuera de `estilos/tema-solaris.css` (y de los temas guardados como dato). Todo va por tokens `--s-*`. La prueba existente lo comprueba: no la debilites.
- Todo en **español**: código, textos, comentarios y mensajes de error.
- No toques tablas ni consultas de origen. No escuches en `0.0.0.0`.
- Cada cambio actualiza su `.md` en `docs/`. Los documentos no nombran a personas.

---

## 1. Temas: SOLARIS predeterminado, duplicar y personalizar

**Objetivo:** que un informe salga con el estilo SOLARIS sin hacer nada, y que quien quiera pueda tener su variante sin estropear el original.

1. **Contrato de tema** (JSON, solo datos):
   `{ id, nombre, base: "solaris", claro: { tokens }, oscuro: { tokens }, paletaSeries: string[12], radio, fuente, tamanos: { titulo, etiqueta, cuerpo } }`.
   Los tokens son exactamente los nombres `--s-*` de `tema-solaris.css`. Fuentes: solo una lista corta de fuentes del sistema (Segoe UI Variable, Segoe UI, Arial, Calibri, Consolas).
2. **Tema SOLARIS**: está integrado, va en claro y oscuro y **no se puede borrar ni editar**. Sus valores se leen de `tema-solaris.css` y no se copian a mano en otro sitio: genera el JSON del tema SOLARIS a partir de esa hoja con una prueba que compruebe que coinciden.
3. **Duplicar → personalizar → guardar** con otro `id`. Botón **«Restaurar SOLARIS»** siempre visible.
4. **Dónde se guarda**: el tema es un dato del espacio de trabajo.
   - Dominio: entidad `TemaEspacio`.
   - Aplicación: caso de uso con permisos (Propietario y Editor editan; Lector solo usa).
   - Infraestructura: EF + migración nueva y validación igual que `ServicioInformes`: propiedades cerradas, hex válidos y tamaño máximo.
   - Web: endpoints en `Endpoints/`, finos.
5. **El informe elige su tema**: añade `tema` (id) al informe guardado, junto a `paginas`, y valídalo en el servidor. Al abrirlo, la interfaz aplica los tokens como variables CSS **solo dentro del contenedor del informe** (`.presentacion` / `.informe`), no en toda la aplicación.
6. **Editor de temas**: un diálogo «Tema del informe» abierto desde la cinta del editor (`editor/BarraEditor.tsx`).
   - Muestra a la izquierda los grupos de tokens (fondo, superficie, borde, texto, acento, series, semáforo, encabezado de tabla, tarjeta) y a la derecha una vista previa en vivo con una tarjeta, una columna, una tabla y un filtro.
   - Tiene su propia hoja `estilos/tema-editor.css`.

## 2. Paletas incluidas

Las paletas incluidas son estas. Cada una tiene sus 12 colores en claro y en oscuro, definidas en **un solo fichero de datos** (`visuales/paletas.ts`):

- **SOLARIS**: la de ahora.
- **Naranja, Amarillo, Rojo, Azul y Verde**: las pidió el usuario. Son monocromas con 12 pasos, del más intenso al más suave.
- **Categórica sobria**: apta para daltonismo.
- **Secuencial de un color**.
- **Divergente**.
- **Semáforo**: bien, atención y mal.
- **Por marca**: un color fijo por marca (Jazztel, Yoigo, Más Móvil, Orange), siempre el mismo en todos los informes. Se asigna por **valor** de la categoría, no por posición.

Además:

- El selector de colores por serie (`editor/ColoresDelVisual.tsx`) y el de tono (`editor/ElegirTono.tsx`) muestran la paleta del tema del informe.
- Se puede colorear **por serie** y **por valor**.

## 3. Validaciones de color

- Todo color es hex `#rrggbb`.
- Contraste frente al fondo: **≥ 4,5:1 para el texto** y **≥ 3:1 para las series**, en claro y en oscuro. Si no pasa, aviso en español y sugerencia del valor más cercano que sí pasa (ajustando la luminosidad).
- Un tema importado con colores inválidos se rechaza con un mensaje claro, en el servidor y en la interfaz.
- **Prueba automática**: todas las paletas incluidas pasan el contraste en claro y oscuro (vitest).

## 4. Panel «Estilo» por visual

Amplía la configuración del visual (`editor/PanelConfiguracion.tsx`, `editor/FormatoVisual.tsx`). Separa en ficheros nuevos lo que haga falta para no pasar de 800 líneas. Cada opción va en `Opciones` (`visuales/tipos.ts`) con su valor por defecto **igual al aspecto actual**, y se lee comprobada en `editor/informe.ts`.

| Opción | Detalle |
|---|---|
| Ejes | Mostrar u ocultar, mínimo y máximo fijos o automáticos |
| Rejilla | Sí o no; horizontal o vertical |
| Leyenda | Posición (arriba, derecha, abajo, oculta) |
| Etiquetas de datos | Posición, decimales |
| Fondo, borde, sombra, radio | Por visual; los colores siempre del tema (índice o token, nunca hex suelto) |
| **Degradado de la tarjeta** | Encendido por defecto; se puede apagar **solo** por visual, nunca para todo el informe |
| Formato de número y fecha | es-ES, 2 decimales por defecto, EUR, %, miles (K) y millones (M) |
| Valores nulos | Mostrar «—», 0 u ocultar |
| **Formato condicional** | Reglas («si valor < X, color Y»), degradado de color y semáforo, sobre tabla, matriz y tarjeta. Reutiliza `--s-semaforo-*` y `--s-calor-*` |
| **Mini gráfica en la tarjeta** | Línea o columnas pequeñas bajo la cifra, con el campo de periodo de la tarjeta (`campoPeriodo`) y en el color del tono |

## 5. Anomalías y particularidades de SOLARIS

- **Anomalías**: opción por visual en líneas, columnas, combinado y tabla.
  - «Marcar valores anómalos»: fuera de ±2 desviaciones típicas de la serie, o fuera de una banda objetivo.
  - El punto o la celda se marca con un anillo en `--s-error` y un aviso en el tooltip («Valor anómalo: 3,1 σ por encima de la media»).
  - El cálculo va en una función pura sin interfaz (`visuales/anomalias.ts`), con pruebas.
- **Muestra mínima**: hoy solo existe en la tabla. Llévala a la tarjeta y a la matriz (gris y sin color por debajo del mínimo).
- **«Cuanto menor, mejor»** (`sentido`) debe respetarse en el semáforo, el formato condicional y las anomalías.

## 6. Filtros

- **Selección múltiple con Ctrl**: en segmentaciones de lista y en gráficos (selección cruzada).
- **Filtros movibles**: arrastrar para reordenarlos dentro de su tarjeta, tanto a la izquierda como arriba.
- **Orientación de la tarjeta de filtros**: ya existe (izquierda/arriba). Añade «abajo» en `hoja.ts`, en el servidor y en las pruebas. El degradado de la tarjeta de filtros **no se quita**.

## 7. Hoja (mejoras sobre lo hecho)

- **Zoom de la hoja** en la barra de páginas: «Ajustar al ancho» (actual), 50 %, 75 % y 100 %.
- **Escala real**: el alto de las filas de la rejilla (`FILA` en `editor/rejilla.ts`) debe escalar con el ancho de la hoja, para que una hoja vertical no deforme los visuales. Mantén las cajas guardadas compatibles.
- **Marca del fin de hoja**: si el contenido pasa del alto, dibuja una línea discontinua donde termina la hoja, porque al imprimir se corta ahí.
- **Imprimir**: `@page` con el tamaño y la orientación de la hoja (A4 y Carta).

## 8. Aspecto de programa en el resto de pantallas

El marco ya es de programa. Las pantallas interiores todavía parecen páginas web. Ajústalas con el mismo lenguaje: barra de herramientas arriba, lista o tabla densa y panel de detalle a la derecha.

- `Modelos.tsx`: lista de modelos con barra (Nuevo en blanco, Desde datos, Actualizar, Borrar) y detalle a la derecha.
- `Conexiones.tsx`: orígenes a la izquierda y detalle de la conexión a la derecha.
- `portal/Portal.tsx`: rejilla de áreas más compacta y botón «+ Informe en blanco» directo en cada área.

## 9. Pruebas y entrega

- **vitest**: paletas y contraste, lectura de temas, anomalías, opciones nuevas leídas con valores por defecto y zoom/escala de la hoja.
- **xUnit**: tema (crear, duplicar, no borrar SOLARIS, permisos, hex inválido) y `tema`/`filtros: "abajo"` en el informe.
- Ejecuta y deja en verde: `npm run build`, `npx vitest run`, `npx oxlint` (sin errores nuevos) y `dotnet test SolarisBi.slnx`.
- Documenta en `docs/paso-C-temas-y-estilo.md`: qué hay, dónde está cada cosa y el contrato JSON del tema. Enlázalo desde `README.md`.
- **No hagas commit de datos, bases, claves ni copias.** No hagas push.

Al terminar, responde con:

1. Lista de ficheros nuevos y cambiados, con sus líneas.
2. Resultado de las cuatro comprobaciones.
3. Lo que no hayas podido hacer y por qué.
