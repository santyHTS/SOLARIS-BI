// Las fórmulas se escriben en español: suma(Ventas[Importe]) / suma(Metas[Meta]). Es la misma tabla que usa el motor
// (FuncionesEspanol.cs): cada función en español equivale a una interna, con el nombre de DAX, que se sigue admitiendo.

/** Español → interna. La primera de cada interna es la que se escribe y se enseña. */
export const PARES: [string, string][] = [
  ["SUMA", "SUM"], ["PROMEDIO", "AVERAGE"], ["MINIMO", "MIN"], ["MAXIMO", "MAX"], ["CONTAR", "COUNT"],
  ["DISTINTOS", "DISTINCTCOUNT"], ["CONTAR_DISTINTOS", "DISTINCTCOUNT"], ["FILAS", "COUNTROWS"], ["CONTAR_FILAS", "COUNTROWS"],
  ["CALCULAR", "CALCULATE"], ["SIN_FILTRAR", "ALL"], ["TODO", "ALL"], ["QUITAR_FILTROS", "REMOVEFILTERS"],
  ["DIVIDIR", "DIVIDE"], ["REDONDEAR", "ROUND"], ["ABS", "ABS"], ["ENTERO", "INT"], ["REDONDEAR_ABAJO", "FLOOR"],
  ["REDONDEAR_ARRIBA", "CEILING"], ["RAIZ", "SQRT"], ["POTENCIA", "POWER"], ["RESIDUO", "MOD"],
  ["SI", "IF"], ["SEGUN", "SWITCH"], ["Y", "AND"], ["O", "OR"], ["NO", "NOT"],
  ["ES_VACIO", "ISBLANK"], ["VACIO", "BLANK"], ["SI_VACIO", "COALESCE"],
  ["CONCATENAR", "CONCAT"], ["TEXTO", "TOTEXT"], ["VALOR", "VALUE"], ["MAYUSCULAS", "UPPER"], ["MINUSCULAS", "LOWER"],
  ["RECORTAR", "TRIM"], ["LARGO", "LEN"], ["IZQUIERDA", "LEFT"], ["DERECHA", "RIGHT"], ["EXTRAER", "MID"],
  ["SUSTITUIR", "SUBSTITUTE"], ["CONTIENE", "CONTAINSSTRING"],
  ["AÑO", "YEAR"], ["ANIO", "YEAR"], ["MES", "MONTH"], ["DIA", "DAY"], ["TRIMESTRE", "QUARTER"], ["SEMANA", "WEEKNUM"],
  ["DIA_SEMANA", "WEEKDAY"], ["FECHA", "DATE"], ["DIFERENCIA_FECHAS", "DATEDIFF"], ["INICIO_DE", "STARTOF"],
];

/** En mayúsculas y sin tildes (la ñ se queda). */
export const normalizar = (s: string) => s.toUpperCase().replace(/[ÁÉÍÓÚÜ]/g, c => ({ Á: "A", É: "E", Í: "I", Ó: "O", Ú: "U", Ü: "U" })[c]!);

const A_MOTOR = new Map(PARES.map(([es, motor]) => [es, motor]));
const A_ESPANOL = new Map<string, string>();
for (const [es, motor] of PARES) if (!A_ESPANOL.has(motor)) A_ESPANOL.set(motor, es);

/** El nombre interno de una función escrita en español o con su nombre de DAX. */
export const aMotor = (nombre: string) => { const n = normalizar(nombre); return A_MOTOR.get(n) ?? n; };
/** Cómo se escribe en español una función: «suma», «dividir»… */
export const aEspanol = (nombre: string) => (A_ESPANOL.get(aMotor(nombre)) ?? nombre).toLowerCase();

/** Las agregaciones admiten condiciones detrás: «suma(V[Importe], V[Zona] = "Norte")». */
export const AGREGACIONES_MOTOR = new Set(["SUM", "AVERAGE", "AVG", "MIN", "MAX", "COUNT", "DISTINCTCOUNT", "COUNTROWS"]);

const CLAVES: Record<string, string> = { AND: "y", OR: "o", NOT: "no", IN: "en", TRUE: "verdadero", FALSE: "falso" };
const SOLO_DAX = new Set([...PARES.map(p => p[1]), ...Object.keys(CLAVES)].filter(m => m !== "ABS" && !A_MOTOR.has(m)));

/** ¿La fórmula usa nombres de DAX (SUM, DIVIDE, IF, AND…)? Entonces se enseña traducida al español. */
export function tieneDax(s: string): boolean {
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '"' || c === "'" || c === "[") { const cierra = c === "[" ? "]" : c; i++; while (i < s.length && !(s[i] === cierra && s[i + 1] !== cierra)) i += s[i] === cierra ? 2 : 1; i++; continue; }
    if (/[\p{L}_]/u.test(c)) {
      let j = i; while (j < s.length && /[\p{L}\p{N}_.]/u.test(s[j])) j++;
      if (s[j] !== "[" && SOLO_DAX.has(s.slice(i, j).toUpperCase())) return true;
      i = j; continue;
    }
    i++;
  }
  return false;
}

/** Cómo se enseña una fórmula: en español (las escritas antes en DAX, traducidas; las demás, tal cual). */
export const enEspanol = (s: string) => (tieneDax(s) ? traducir(s) : s);

/**
 * La misma fórmula escrita en español: los nombres de funciones y las palabras clave cambian; campos, medidas, textos y
 * números se quedan igual. Sirve para enseñar en español las medidas escritas antes en DAX.
 */
export function traducir(s: string): string {
  let r = "", i = 0;
  const hasta = (j: number, c: string) => { j++; while (j < s.length) { if (s[j] === c) { if (s[j + 1] === c) { j += 2; continue; } return j + 1; } j++; } return s.length; };
  while (i < s.length) {
    const c = s[i];
    if (c === '"' || c === "'" || c === "[") { const j = hasta(i, c === "[" ? "]" : c); r += s.slice(i, j); i = j; continue; }
    if (/[\p{L}_]/u.test(c)) {
      let j = i; while (j < s.length && /[\p{L}\p{N}_.]/u.test(s[j])) j++;
      const palabra = s.slice(i, j);
      let k = j; while (k < s.length && s[k] === " ") k++;
      if (s[j] === "[") r += palabra; // una tabla: Tabla[Columna]
      else if (s[k] === "(") r += aEspanol(palabra);
      else r += CLAVES[palabra.toUpperCase()] ?? palabra;
      i = j; continue;
    }
    r += c; i++;
  }
  return r;
}
