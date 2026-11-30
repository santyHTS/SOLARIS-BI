# Modelo de datos, transformaciones y medidas

## Qué es un modelo

Un modelo junta tablas de **varias conexiones** (por ejemplo ventas en SQL Server, agentes en un CSV y metas en PostgreSQL),
las transforma, las relaciona y define **medidas**. Se guarda como JSON (sin datos ni credenciales) y se carga en un motor en memoria
(DuckDB). Los orígenes solo se leen al **actualizar**; las consultas nunca tocan los orígenes.

```
Origen → lectura en flujo → tabla cruda → pasos de transformación → tabla del modelo
                                                                      ↓
                  medidas + relaciones + filtros → consulta → resultado
```

- **Actualizar:** manual, programada (cada 15 min … cada día) o al arrancar. Cada carga crea un esquema nuevo y, solo si termina bien,
  sustituye al anterior: nunca se ve un modelo a medias. Si un origen falla, el modelo anterior sigue disponible y el historial guarda el motivo.
- **Límites** (`Motor` en la configuración): 5.000.000 filas por tabla (`MaxFilasPorTabla`; si se supera, se avisa y se marca la tabla como truncada),
  2 GB de memoria (`MemoriaMaxMB`), 300 s por tabla (`TopeTablaSegundos`), 3 intentos por tabla.
- **Tipos:** los números se cargan como `BIGINT` o `DOUBLE` (los decimales de SQL pasan a `DOUBLE`: para cifras muy grandes con muchos decimales
  puede haber diferencias del orden de 1e-10 relativo), las fechas como `TIMESTAMP`. Lo que no se pueda convertir queda vacío y se avisa.

## Pasos de transformación

Se aplican en orden y cada uno se valida contra las columnas que existen en ese punto; el error dice qué paso falla y qué columnas hay.

| Paso | Qué hace |
|---|---|
| `seleccionar` / `quitar` | Elige o descarta columnas |
| `renombrar` | Cambia el nombre de una columna |
| `tipo` | texto, entero, decimal (con `separadorDecimal` «,» para «1.520,50»), fecha, fechahora, booleano. Lo que no convierte queda vacío |
| `filtrar` | `=`, `<>`, `>`, `>=`, `<`, `<=`, contiene, empiezaCon, terminaCon, vacio, noVacio, en, noEn |
| `ordenar`, `duplicados` | Ordena; quita filas repetidas (completas o por columnas clave) |
| `reemplazar`, `dividir` | Sustituye texto; divide una columna por un separador en varias |
| `calculada`, `condicional` | Columna nueva con una expresión; o con reglas «si… entonces… en otro caso» |
| `agrupar` | Agrupa y calcula suma, promedio, mínimo, máximo, contar, contar distintos |
| `combinar`, `anexar` | Une con otra tabla del modelo (izquierda, interna, derecha, completa) o añade sus filas |

**No disponible:** `pivotar`. Se rechaza al guardar con un mensaje claro; alternativa: `agrupar` sobre una columna calculada por categoría.

**Tabla calendario:** se genera a partir del rango de fechas de otra tabla (Fecha, Año, Trimestre, Mes, NombreMes, Semana, DíaSemana, AñoMes).

## Relaciones

Une una columna del lado **muchos** con la del lado **uno** (que no puede tener valores repetidos). El filtro va del «uno» al «muchos».
Al cargar se comprueba cada una: tablas y columnas existentes, tipos compatibles, **unicidad del lado «uno»** y filas sin correspondencia.
Una relación inválida **no se usa** (la consulta que la necesita da un error que explica por qué): usarla multiplicaría los totales.

- Cardinalidades: `muchos-uno` y `uno-uno`. **Muchos-a-muchos no se admite** en esta versión (use una tabla puente).
- Dirección `simple` o `doble`; puede desactivarse sin borrarla.
- «Buscar relaciones» sugiere uniones por nombre de columna y unicidad; no crea nada sin que se acepte.

## Lenguaje de expresiones

Se usa en columnas calculadas, condiciones y medidas. Es un lenguaje **propio con lista cerrada de funciones**: cualquier otro nombre es un error,
así que una fórmula no puede introducir SQL. Referencias: `Tabla[Columna]`, `'Mi tabla'[Columna]`, `[Medida]` (o `[Columna]` en una columna calculada).
Texto entre comillas dobles; operadores `+ - * / % &` (concatenar), `= <> < <= > >=`, `AND OR NOT`, `IN {…}`.

**Filas:** IF, SWITCH, DIVIDE, ABS, ROUND, FLOOR, INT, CEILING, SQRT, POWER, MOD, UPPER, LOWER, TRIM, LEN, LEFT, RIGHT, MID, CONCAT, SUBSTITUTE,
CONTAINSSTRING, TOTEXT, VALUE, YEAR, MONTH, DAY, QUARTER, WEEKNUM, WEEKDAY, DATE, DATEDIFF, STARTOF, ISBLANK, BLANK, COALESCE.

**Medidas:** SUM, AVERAGE, MIN, MAX, COUNT, DISTINCTCOUNT, COUNTROWS, CALCULATE, ALL / REMOVEFILTERS, más lo anterior.

```
Importe        = SUM(Ventas[Importe])
Cumplimiento   = DIVIDE([Importe], SUM(Metas[Meta]))
Importe total  = CALCULATE([Importe], ALL(Agentes))
Peso           = DIVIDE([Importe], [Importe total])
Importe Norte  = CALCULATE([Importe], Agentes[Equipo] = "Norte")
```

### Cómo se calculan (importante para fiarse de las cifras)

- Cada agregación con su contexto es un **bloque** que se calcula sobre su propia tabla de hechos y se une por las dimensiones que comparte.
  Por eso **dos tablas de hechos (ventas y metas) no se multiplican entre sí** y una meta sin ventas sigue apareciendo.
- `ALL(Tabla)` o `ALL(Tabla[Col])` quita esos filtros y esa dimensión del cálculo (útil para «% del total»).
- Un filtro de `CALCULATE` sobre una columna **sustituye** el contexto de esa columna (como en DAX).
- Las filas con dimensión vacía (por ejemplo, una venta sin agente) aparecen como fila vacía: el total siempre cuadra.
- El **total general se recalcula**, no se suma: para un cumplimiento o un promedio, sumar filas daría otra cifra.
- Los valores de los filtros van siempre como parámetros; los nombres de tabla y columna salen del catálogo cargado.
- Semántica SQL de vacíos: `DIVIDE` devuelve vacío si el divisor es 0 o vacío; una suma sin filas es vacía.

### Cálculos rápidos (sobre el resultado)

% del total, acumulado, variación, variación %, media móvil (2-365) y ranking. Acumulado, variación y media móvil se ordenan por la primera dimensión
y reinician por las demás.

### Fuera de esta versión (dicho de antemano)

`SUMX`/iteradores, funciones de inteligencia de tiempo (mismo periodo del año anterior, acumulado del año…), `FILTER`, `VALUES`, `KEEPFILTERS`,
relaciones muchos-a-muchos, seguridad por filas, jerarquías con exploración (se guardan en el modelo; la navegación llega con los visuales) y autocompletado
del editor (hay selectores para insertar campos, medidas y funciones).
