/** Escala lineal de un dominio de datos a píxeles. */
export function lineal(d0: number, d1: number, r0: number, r1: number) {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  return (v: number) => r0 + (v - d0) * k;
}

/** Dominio «redondo» y sus marcas (pasos de 1, 2, 2,5 o 5 por potencias de diez). */
export function marcas(min: number, max: number, cuantas = 5): { min: number; max: number; valores: number[] } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) { min = 0; max = 1; }
  if (min === max) { if (max === 0) max = 1; else if (max > 0) min = 0; else max = 0; }
  const bruto = (max - min) / Math.max(1, cuantas);
  const pot = Math.pow(10, Math.floor(Math.log10(bruto)));
  const paso = [1, 2, 2.5, 5, 10].map(m => m * pot).find(p => p >= bruto)!;
  const lo = Math.floor(min / paso) * paso;
  const hi = Math.ceil(max / paso) * paso;
  const valores: number[] = [];
  for (let i = 0; lo + i * paso <= hi + paso / 1e6; i++) valores.push(Number((lo + i * paso).toPrecision(12)));
  return { min: lo, max: hi, valores };
}

/** Dominio de barras: siempre incluye el cero, para no exagerar diferencias. */
export function dominioConCero(valores: (number | null)[]): [number, number] {
  const v = valores.filter((x): x is number => x !== null && Number.isFinite(x));
  return [Math.min(0, ...v), Math.max(0, ...v)];
}

export type Rect = { x: number; y: number; w: number; h: number };

/** Treemap «squarified»: rectángulos de área proporcional al valor y lo más cuadrados posible. Los valores deben ser > 0. */
export function treemap(valores: number[], zona: Rect): Rect[] {
  const total = valores.reduce((a, b) => a + b, 0);
  if (total <= 0) return valores.map(() => ({ x: zona.x, y: zona.y, w: 0, h: 0 }));
  const areas = valores.map(v => (v / total) * zona.w * zona.h);
  const salida: Rect[] = [];
  let { x, y, w, h } = zona;
  let i = 0;
  const peor = (fila: number[], lado: number) => {
    const s = fila.reduce((a, b) => a + b, 0);
    return Math.max(...fila.map(a => Math.max((lado * lado * a) / (s * s), (s * s) / (lado * lado * a))));
  };
  while (i < areas.length) {
    const lado = Math.min(w, h);
    const fila = [areas[i]];
    let j = i + 1;
    while (j < areas.length && peor([...fila, areas[j]], lado) <= peor(fila, lado)) fila.push(areas[j++]);
    const suma = fila.reduce((a, b) => a + b, 0);
    if (w >= h) {
      const ancho = suma / h;
      let yy = y;
      for (const a of fila) { salida.push({ x, y: yy, w: ancho, h: a / ancho }); yy += a / ancho; }
      x += ancho; w -= ancho;
    } else {
      const alto = suma / w;
      let xx = x;
      for (const a of fila) { salida.push({ x: xx, y, w: a / alto, h: alto }); xx += a / alto; }
      y += alto; h -= alto;
    }
    i = j;
  }
  return salida;
}
