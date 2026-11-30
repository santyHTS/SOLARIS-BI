import { useState } from "react";
import { marca, usePista, type Interaccion } from "./comun";
import { lineal, marcas } from "./escalas";
import { corto, formatear } from "./formato";
import type { Valor } from "./tipos";

export type PuntoDisp = { detalle: string | null; nombre: string; x: number; y: number; tam: number | null; clase: string; serie?: string };

type Props = {
  ancho: number; alto: number; campo: string; puntos: PuntoDisp[];
  nombres: { x: string; y: string; tam?: string }; formatos: { x?: string; y?: string; tam?: string };
  /** Líneas que dividen en cuadrantes (promedio de los puntos o total calculado por el motor). */
  corte: { x: number; y: number; rotulo: string } | null;
  interaccion: Interaccion;
  alSeleccionarVarios: (puntos: Valor[][]) => void;
};

type Caja = { x0: number; y0: number; x1: number; y1: number };

/** Dispersión con cuadrantes. Se puede pulsar un punto, arrastrar una zona o pulsar el nombre de un cuadrante. */
export function Dispersion(p: Props) {
  const pista = usePista();
  const [zona, setZona] = useState<Caja | null>(null);
  const m = { izq: 62, der: 14, sup: 14, inf: 40 };
  const w = Math.max(10, p.ancho - m.izq - m.der), h = Math.max(10, p.alto - m.sup - m.inf);
  const ext = (v: number[]) => {
    const lo = Math.min(...v), hi = Math.max(...v), margen = (hi - lo || Math.abs(hi) || 1) * 0.08;
    return marcas(lo >= 0 ? Math.max(0, lo - margen) : lo - margen, hi + margen, 5);
  };
  const ex = ext(p.puntos.map(q => q.x).concat(p.corte ? [p.corte.x] : []));
  const ey = ext(p.puntos.map(q => q.y).concat(p.corte ? [p.corte.y] : []));
  const x = lineal(ex.min, ex.max, 0, w), y = lineal(ey.min, ey.max, h, 0);
  const tamMax = Math.max(0, ...p.puntos.map(q => q.tam ?? 0));
  const radio = (t: number | null) => (tamMax > 0 && t !== null ? 4 + Math.sqrt(Math.max(0, t) / tamMax) * 12 : 5);

  const seleccionar = (lista: PuntoDisp[]) => {
    const vistos = new Set<string>();
    const sel: Valor[][] = [];
    for (const q of lista)
      if (q.detalle !== null && !vistos.has(q.detalle)) { vistos.add(q.detalle); sel.push([{ campo: p.campo, valor: q.detalle }]); }
    p.alSeleccionarVarios(sel);
  };

  const posicion = (e: React.PointerEvent<SVGRectElement>) => {
    const c = e.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(w, e.clientX - c.left)), y: Math.max(0, Math.min(h, e.clientY - c.top)) };
  };
  const soltar = () => {
    if (!zona) return;
    const [a, b] = [Math.min(zona.x0, zona.x1), Math.max(zona.x0, zona.x1)];
    const [c, d] = [Math.min(zona.y0, zona.y1), Math.max(zona.y0, zona.y1)];
    if (b - a > 4 || d - c > 4) seleccionar(p.puntos.filter(q => x(q.x) >= a && x(q.x) <= b && y(q.y) >= c && y(q.y) <= d));
    setZona(null);
  };

  const cuadrantes = p.corte ? [
    { nombre: "Arriba izquierda", tx: 6, ty: 14, ancla: "start", dentro: (q: PuntoDisp) => q.x < p.corte!.x && q.y >= p.corte!.y },
    { nombre: "Arriba derecha", tx: w - 6, ty: 14, ancla: "end", dentro: (q: PuntoDisp) => q.x >= p.corte!.x && q.y >= p.corte!.y },
    { nombre: "Abajo izquierda", tx: 6, ty: h - 8, ancla: "start", dentro: (q: PuntoDisp) => q.x < p.corte!.x && q.y < p.corte!.y },
    { nombre: "Abajo derecha", tx: w - 6, ty: h - 8, ancla: "end", dentro: (q: PuntoDisp) => q.x >= p.corte!.x && q.y < p.corte!.y },
  ] : [];

  return (
    <div className="lienzo-svg" ref={pista.caja}>
      <svg width={p.ancho} height={p.alto} role="group" aria-label="Dispersión">
        <g transform={`translate(${m.izq},${m.sup})`}>
          {ey.valores.map(v => <g key={v} transform={`translate(0,${y(v)})`}><line x2={w} className="rejilla-g" /><text x={-6} dy="0.32em" textAnchor="end" className="texto-eje">{corto(v, p.formatos.y)}</text></g>)}
          {ex.valores.map(v => <text key={v} x={x(v)} y={h + 16} textAnchor="middle" className="texto-eje">{corto(v, p.formatos.x)}</text>)}
          <text x={w / 2} y={h + 34} textAnchor="middle" className="texto-eje fuerte">{p.nombres.x}</text>
          <text transform={`translate(${-48},${h / 2}) rotate(-90)`} textAnchor="middle" className="texto-eje fuerte">{p.nombres.y}</text>

          {/* superficie para arrastrar una zona (queda debajo de los puntos) */}
          <rect width={w} height={h} className="zona-arrastre"
            onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); const q = posicion(e); setZona({ x0: q.x, y0: q.y, x1: q.x, y1: q.y }); }}
            onPointerMove={e => { if (zona) { const q = posicion(e); setZona({ ...zona, x1: q.x, y1: q.y }); } }}
            onPointerUp={soltar} />

          {p.corte && (
            <>
              <line x1={x(p.corte.x)} x2={x(p.corte.x)} y2={h} className="corte"><title>{`${p.nombres.x} ${p.corte.rotulo}: ${formatear(p.corte.x, p.formatos.x)}`}</title></line>
              <line y1={y(p.corte.y)} y2={y(p.corte.y)} x2={w} className="corte"><title>{`${p.nombres.y} ${p.corte.rotulo}: ${formatear(p.corte.y, p.formatos.y)}`}</title></line>
            </>
          )}
          {cuadrantes.map(c => (
            <text key={c.nombre} x={c.tx} y={c.ty} textAnchor={c.ancla as "start" | "end"} className="cuadrante" tabIndex={0} role="button"
              aria-label={`Seleccionar el cuadrante ${c.nombre}`} onClick={() => seleccionar(p.puntos.filter(c.dentro))}
              onKeyDown={e => { if (e.key === "Enter") seleccionar(p.puntos.filter(c.dentro)); }}>
              {c.nombre} ({p.puntos.filter(c.dentro).length})
            </text>
          ))}

          {p.puntos.map((q, i) => (
            <circle key={i} cx={x(q.x)} cy={y(q.y)} r={radio(q.tam)}
              {...marca(p.interaccion, [{ campo: p.campo, valor: q.detalle }],
                [q.nombre + (q.serie ? ` · ${q.serie}` : ""), `${p.nombres.x}: ${formatear(q.x, p.formatos.x)}`, `${p.nombres.y}: ${formatear(q.y, p.formatos.y)}`,
                  ...(p.nombres.tam ? [`${p.nombres.tam}: ${formatear(q.tam, p.formatos.tam)}`] : [])], pista, `burbuja relleno ${q.clase}`)} />
          ))}
          {zona && <rect className="zona" x={Math.min(zona.x0, zona.x1)} y={Math.min(zona.y0, zona.y1)} width={Math.abs(zona.x1 - zona.x0)} height={Math.abs(zona.y1 - zona.y0)} />}
        </g>
      </svg>
      {pista.nodo}
    </div>
  );
}
