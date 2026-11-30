import { useState } from "react";
import type { Visual } from "../visuales/tipos";
import { ajustar, COLUMNAS, FILA, TAMANOS, type Caja } from "./rejilla";

type Props = { visual: Visual; cambiarCaja: (c: Caja) => void; cambiar: (v: Visual) => void };

const ANCHOS: [string, number][] = [["1/5", 12], ["1/4", 15], ["1/3", 20], ["1/2", 30], ["Todo", 60]];

/** Un número que se aplica al salir de la casilla o con Intro, para poder escribirlo entero. */
function Numero({ etiqueta, valor, min, max, paso = 1, aplicar }: { etiqueta: string; valor: number; min: number; max: number; paso?: number; aplicar: (n: number) => void }) {
  const [borrador, setBorrador] = useState<string | null>(null);
  const confirmar = () => {
    if (borrador === null) return;
    const n = Number(borrador);
    setBorrador(null);
    if (borrador.trim() !== "" && Number.isFinite(n) && n !== valor) aplicar(n);
  };
  return (
    <label className="campo">{etiqueta}
      <input type="number" min={min} max={max} step={paso} value={borrador ?? valor} onChange={e => setBorrador(e.target.value)}
        onBlur={confirmar} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); confirmar(); } }} />
    </label>
  );
}

/** Tamaño y posición exactos. El tamaño inicial de cada tipo solo cambia si la persona lo cambia. */
export function TamanoVisual({ visual, cambiarCaja, cambiar }: Props) {
  const c = visual.caja;
  const t = TAMANOS[visual.tipo];
  const poner = (p: Partial<Caja>) => cambiarCaja(ajustar({ ...c, ...p }, visual.tipo));
  const proporcion = visual.opciones.mantenerProporcion;
  /** Con la proporción fijada, al cambiar un lado cambia el otro. */
  const ancho = (w: number) => poner(proporcion ? { w, h: Math.round((c.h * w) / c.w) } : { w });
  const alto = (h: number) => poner(proporcion ? { h, w: Math.round((c.w * h) / c.h) } : { h });
  const inicial = c.w === t.w && c.h === t.h;

  return (
    <div className="tamano-visual">
      <div className="selector-segmentos" role="group" aria-label="Anchos habituales">
        {ANCHOS.filter(a => a[1] >= t.minW).map(([n, w]) => <button key={n} type="button" aria-pressed={c.w === w} onClick={() => ancho(w)}>{n}</button>)}
      </div>
      <div className="cuatro-numeros">
        <Numero etiqueta={`Ancho (de ${COLUMNAS})`} valor={c.w} min={t.minW} max={COLUMNAS} aplicar={ancho} />
        <Numero etiqueta="Alto (px)" valor={c.h * FILA} min={t.minH * FILA} max={3200} paso={FILA} aplicar={px => alto(Math.round(px / FILA))} />
        <Numero etiqueta="Columna" valor={c.x + 1} min={1} max={COLUMNAS} aplicar={x => poner({ x: x - 1 })} />
        <Numero etiqueta="Fila" valor={c.y + 1} min={1} max={10000} aplicar={y => poner({ y: y - 1 })} />
      </div>
      <label className="casilla">
        <input type="checkbox" checked={proporcion} onChange={e => cambiar({ ...visual, opciones: { ...visual.opciones, mantenerProporcion: e.target.checked } })} />
        Mantener proporción
      </label>
      <button type="button" className="btn compacto" disabled={inicial} onClick={() => poner({ w: t.w, h: t.h })}>Restablecer tamaño</button>
      <p className="suave panel-nota">También se puede arrastrar la cabecera para moverlo y estirar desde los bordes o las esquinas (con Mayús, sin deformar).</p>
    </div>
  );
}
