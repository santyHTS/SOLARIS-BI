// Cifras en cultura es-ES, como pide la guía: dos decimales y «%» separado.
// «always»: por defecto es-ES no separa los millares de las cifras de cuatro dígitos (1554 en vez de 1.554).
const f = (o: Intl.NumberFormatOptions) => new Intl.NumberFormat("es-ES", { useGrouping: "always", ...o });
const PORCENTAJE = f({ style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ENTERO = f({ maximumFractionDigits: 0 });
const MONEDA = f({ minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NUMERO = f({ maximumFractionDigits: 2 });
const CORTO = f({ notation: "compact", maximumFractionDigits: 1 });
const CORTO_PCT = f({ style: "percent", maximumFractionDigits: 1 });

export function formatear(v: unknown, formato?: string): string {
  if (v === null || v === undefined) return "";
  if (typeof v !== "number") return String(v);
  switch (formato) {
    case "porcentaje": return PORCENTAJE.format(v);
    case "entero": return ENTERO.format(v);
    case "moneda": return MONEDA.format(v);
    default: return NUMERO.format(v);
  }
}

/** Versión corta para ejes y etiquetas sobre las marcas. */
export function corto(v: number, formato?: string): string {
  if (formato === "porcentaje") return CORTO_PCT.format(v);
  return Math.abs(v) >= 10000 ? CORTO.format(v) : NUMERO.format(v);
}

export const etiqueta = (c: string | null) => c ?? "(vacío)";
export const recortar = (s: string, max: number) => (s.length <= max ? s : s.slice(0, Math.max(1, max - 1)) + "…");
