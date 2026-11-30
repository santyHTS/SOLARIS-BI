export function diffSqlEquipo(aprobada: string | null, propuesta: string | null) {
  const a = aprobada?.split(/\r?\n/) ?? [];
  const b = propuesta?.split(/\r?\n/) ?? [];
  let inicio = 0;
  while (inicio < Math.min(a.length, b.length) && a[inicio] === b[inicio]) inicio++;
  let fin = 0;
  while (fin < Math.min(a.length, b.length) - inicio && a[a.length - fin - 1] === b[b.length - fin - 1]) fin++;
  return [
    ...a.slice(0, inicio).map(linea => "  " + linea),
    ...a.slice(inicio, a.length - fin).map(linea => "− " + linea),
    ...b.slice(inicio, b.length - fin).map(linea => "+ " + linea),
    ...a.slice(a.length - fin).map(linea => "  " + linea),
  ].join("\n");
}
