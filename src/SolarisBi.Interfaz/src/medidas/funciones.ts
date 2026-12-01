// Las funciones que admite una medida, en español: estructura, qué hace y un ejemplo. Las mismas que acepta el motor
// (que también entiende sus nombres de DAX, para las medidas escritas antes).
import { aMotor } from "./espanol";

export type Funcion = {
  /** Cómo se escribe: «suma», «dividir»… */
  nombre: string;
  /** El nombre interno (el de DAX). */
  motor: string;
  /** Argumentos en orden; los opcionales entre corchetes. */
  args: string[];
  descripcion: string;
  ejemplo: string;
  grupo: "Agregación" | "Filtros" | "Lógica" | "Matemáticas" | "Texto" | "Fechas";
};

const F = (nombre: string, motor: string, args: string[], grupo: Funcion["grupo"], descripcion: string, ejemplo: string): Funcion =>
  ({ nombre, motor, args, grupo, descripcion, ejemplo });

export const FUNCIONES: Funcion[] = [
  F("suma", "SUM", ["columna", "[condiciones…]"], "Agregación", "Suma los valores de una columna numérica. Detrás puedes poner condiciones: solo suma las filas que las cumplen.",
    `suma(Ventas[Importe], Agentes[Equipo] = "Norte")`),
  F("promedio", "AVERAGE", ["columna", "[condiciones…]"], "Agregación", "Promedio de los valores de una columna numérica (con condiciones si las pones).", "promedio(Ventas[Importe])"),
  F("minimo", "MIN", ["columna", "[condiciones…]"], "Agregación", "El valor más pequeño de la columna.", "minimo(Ventas[Fecha])"),
  F("maximo", "MAX", ["columna", "[condiciones…]"], "Agregación", "El valor más grande de la columna.", "maximo(Ventas[Fecha])"),
  F("contar", "COUNT", ["columna", "[condiciones…]"], "Agregación", "Cuántas filas tienen valor en la columna (no cuenta los vacíos).", "contar(Ventas[Cliente])"),
  F("distintos", "DISTINCTCOUNT", ["columna", "[condiciones…]"], "Agregación", "Cuántos valores distintos hay en la columna.", "distintos(Ventas[Cliente])"),
  F("filas", "COUNTROWS", ["tabla", "[condiciones…]"], "Agregación", "Cuántas filas tiene la tabla (con los filtros aplicados).", `filas(Llamadas, Llamadas[Rellamada] = "Sí")`),
  F("calcular", "CALCULATE", ["medida o cálculo", "condición", "[más condiciones…]"], "Filtros",
    "Calcula una medida o un cálculo solo donde se cumplen las condiciones, o sin algunos filtros con sin_filtrar.", `calcular([Importe], Agentes[Equipo] = "Norte")`),
  F("sin_filtrar", "ALL", ["tabla o columna"], "Filtros", "Dentro de calcular o como condición: no tiene en cuenta los filtros de esa tabla o columna (útil para el % del total).",
    "calcular([Importe], sin_filtrar(Agentes))"),
  F("dividir", "DIVIDE", ["numerador", "denominador", "[si el divisor es 0]"], "Matemáticas",
    "Divide igual que «/» (que tampoco da error si el divisor es 0); con el tercer valor eliges qué devolver en ese caso.", "dividir(suma(Ventas[Importe]), suma(Metas[Meta]), 0)"),
  F("redondear", "ROUND", ["valor", "[decimales]"], "Matemáticas", "Redondea al número de decimales indicado.", "redondear([Margen], 2)"),
  F("abs", "ABS", ["valor"], "Matemáticas", "El valor sin signo.", "abs([Diferencia])"),
  F("entero", "INT", ["valor"], "Matemáticas", "La parte entera (redondea hacia abajo).", "entero([Promedio])"),
  F("redondear_abajo", "FLOOR", ["valor"], "Matemáticas", "Redondea hacia abajo.", "redondear_abajo([Promedio])"),
  F("redondear_arriba", "CEILING", ["valor"], "Matemáticas", "Redondea hacia arriba.", "redondear_arriba([Promedio])"),
  F("raiz", "SQRT", ["valor"], "Matemáticas", "Raíz cuadrada.", "raiz([Varianza])"),
  F("potencia", "POWER", ["base", "exponente"], "Matemáticas", "Eleva la base al exponente.", "potencia(1 + [Tasa], 12)"),
  F("residuo", "MOD", ["valor", "divisor"], "Matemáticas", "El resto de la división.", "residuo([Unidades], 12)"),
  F("si", "IF", ["condición", "si se cumple", "[si no se cumple]"], "Lógica", "Devuelve un valor u otro según se cumpla la condición.", `si([Importe] > 1000, "Alto", "Bajo")`),
  F("segun", "SWITCH", ["valor", "si es", "devuelve", "[más pares…]", "[si no]"], "Lógica", "Compara un valor con varios y devuelve el resultado del que coincide.",
    `segun(maximo(Ventas[Mes]), 1, "Enero", 2, "Febrero", "Otro")`),
  F("y", "AND", ["condición 1", "condición 2"], "Lógica", "Verdadero si se cumplen las dos. También se escribe entre las dos: «A y B».", "[Importe] > 0 y [Unidades] > 0"),
  F("o", "OR", ["condición 1", "condición 2"], "Lógica", "Verdadero si se cumple alguna. También se escribe entre las dos: «A o B».", "[Importe] = 0 o es_vacio([Importe])"),
  F("no", "NOT", ["condición"], "Lógica", "Lo contrario de la condición.", "no(es_vacio([Importe]))"),
  F("es_vacio", "ISBLANK", ["valor"], "Lógica", "Verdadero si el valor está vacío.", "es_vacio([Meta])"),
  F("vacio", "BLANK", [], "Lógica", "Un valor vacío.", "si([Unidades] = 0, vacio(), [Importe])"),
  F("si_vacio", "COALESCE", ["valor", "si está vacío"], "Lógica", "El valor o, si está vacío, el siguiente.", "si_vacio([Importe], 0)"),
  F("concatenar", "CONCAT", ["texto", "[más textos…]"], "Texto", "Une varios textos.", `concatenar("Total: ", texto([Importe]))`),
  F("texto", "TOTEXT", ["valor"], "Texto", "Convierte un valor en texto.", "texto([Importe])"),
  F("valor", "VALUE", ["texto"], "Texto", "Convierte un texto en número.", "valor(maximo(Ventas[Código]))"),
  F("mayusculas", "UPPER", ["texto"], "Texto", "El texto en mayúsculas.", "mayusculas(maximo(Clientes[Nombre]))"),
  F("minusculas", "LOWER", ["texto"], "Texto", "El texto en minúsculas.", "minusculas(maximo(Clientes[Nombre]))"),
  F("recortar", "TRIM", ["texto"], "Texto", "Quita los espacios del principio y del final.", "recortar(maximo(Clientes[Nombre]))"),
  F("largo", "LEN", ["texto"], "Texto", "Cuántos caracteres tiene el texto.", "largo(maximo(Clientes[Nombre]))"),
  F("izquierda", "LEFT", ["texto", "caracteres"], "Texto", "Los primeros caracteres del texto.", "izquierda(maximo(Clientes[Código]), 3)"),
  F("derecha", "RIGHT", ["texto", "caracteres"], "Texto", "Los últimos caracteres del texto.", "derecha(maximo(Clientes[Código]), 3)"),
  F("extraer", "MID", ["texto", "desde", "caracteres"], "Texto", "Un trozo del texto.", "extraer(maximo(Clientes[Código]), 2, 4)"),
  F("sustituir", "SUBSTITUTE", ["texto", "buscar", "poner"], "Texto", "Cambia un trozo del texto por otro.", `sustituir(maximo(Clientes[Nombre]), "S.A.", "")`),
  F("contiene", "CONTAINSSTRING", ["texto", "buscar"], "Texto", "Verdadero si el texto contiene lo buscado.", `contiene(maximo(Clientes[Nombre]), "Madrid")`),
  F("año", "YEAR", ["fecha"], "Fechas", "El año de una fecha.", "año(maximo(Ventas[Fecha]))"),
  F("mes", "MONTH", ["fecha"], "Fechas", "El mes (1 a 12) de una fecha.", "mes(maximo(Ventas[Fecha]))"),
  F("dia", "DAY", ["fecha"], "Fechas", "El día del mes de una fecha.", "dia(maximo(Ventas[Fecha]))"),
  F("trimestre", "QUARTER", ["fecha"], "Fechas", "El trimestre (1 a 4) de una fecha.", "trimestre(maximo(Ventas[Fecha]))"),
  F("semana", "WEEKNUM", ["fecha"], "Fechas", "El número de semana del año.", "semana(maximo(Ventas[Fecha]))"),
  F("dia_semana", "WEEKDAY", ["fecha"], "Fechas", "El día de la semana (1 lunes … 7 domingo).", "dia_semana(maximo(Ventas[Fecha]))"),
  F("fecha", "DATE", ["año", "mes", "día"], "Fechas", "Construye una fecha.", "fecha(2026, 1, 1)"),
  F("diferencia_fechas", "DATEDIFF", ["inicio", "fin", "unidad"], "Fechas", "Tiempo entre dos fechas en \"dia\", \"semana\", \"mes\", \"año\"…",
    `diferencia_fechas(minimo(Ventas[Fecha]), maximo(Ventas[Fecha]), "dia")`),
  F("inicio_de", "STARTOF", ["fecha", "unidad"], "Fechas", "El inicio del periodo de la fecha (\"mes\", \"año\"…).", `inicio_de(maximo(Ventas[Fecha]), "mes")`),
];

const POR_MOTOR = new Map(FUNCIONES.map(f => [f.motor, f]));
/** La función, escrita en español o con su nombre de DAX. */
export const funcion = (nombre: string) => POR_MOTOR.get(aMotor(nombre));

/** «dividir(numerador, denominador, [si el divisor es 0])» */
export const firma = (f: Funcion) => `${f.nombre}(${f.args.join(", ")})`;

/** Plantillas para empezar, con un campo y una tabla del propio modelo si los hay. */
export function plantillas(campo: string | null, tabla: string | null): { titulo: string; descripcion: string; formula: string }[] {
  const c = campo ?? "Tabla[Columna]", t = tabla ?? "Tabla";
  return [
    { titulo: "Suma", descripcion: "Total de una columna", formula: `suma(${c})` },
    { titulo: "Recuento de filas", descripcion: "Cuántas filas hay", formula: `filas(${t})` },
    { titulo: "Distintos", descripcion: "Cuántos valores diferentes", formula: `distintos(${c})` },
    { titulo: "División", descripcion: "Una cifra entre otra; si el divisor es 0 no da error", formula: `suma(${c}) / filas(${t})` },
    { titulo: "Con condición", descripcion: "Solo las filas que cumplen una condición", formula: `suma(${c}, ${c} > 0)` },
    { titulo: "% del total", descripcion: "Peso de cada valor sobre el total", formula: `suma(${c}) / calcular(suma(${c}), sin_filtrar(${t}))` },
  ];
}
