import { useMemo, useState } from "react";
import type { ResultadoConsulta } from "../api";
import { rotulo } from "../editor/informe";
import type { Interaccion } from "./comun";
import { claveValor } from "./consulta";
import { formatear } from "./formato";
import type { Valor, Visual } from "./tipos";

type Props = { v: Visual; res: ResultadoConsulta; formatoDe: (m: string) => string | undefined; interaccion: Interaccion };

export type Nivel = "bueno" | "medio" | "malo";
export const ICONO: Record<Nivel, string> = { bueno: "▲", medio: "●", malo: "▼" };

/** Semáforo por terciles de la columna; «sentido» dice si lo mayor o lo menor es lo bueno. */
export function nivelSemaforo(valor: number, ordenados: number[], sentido: "mayor" | "menor"): Nivel | null {
  if (ordenados.length < 3 || ordenados[0] === ordenados[ordenados.length - 1]) return null;
  const menores = ordenados.filter(x => x < valor).length;
  const mayores = ordenados.filter(x => x > valor).length;
  const posicion = (menores + (ordenados.length - menores - mayores) / 2) / ordenados.length;
  const alto = sentido === "mayor" ? posicion : 1 - posicion;
  return alto >= 2 / 3 ? "bueno" : alto >= 1 / 3 ? "medio" : "malo";
}

/** Tono del mapa de calor de una columna: 0 es lo peor (rojo) y 5 lo mejor (verde). Sin diferencias no hay color. */
export function tonoCalor(valor: number, minimo: number, maximo: number, sentido: "mayor" | "menor"): number | null {
  if (!(maximo > minimo)) return null;
  const t = Math.max(0, Math.min(1, (valor - minimo) / (maximo - minimo)));
  return Math.min(5, Math.floor((sentido === "mayor" ? t : 1 - t) * 6));
}

export function Tabla({ v, res, formatoDe, interaccion }: Props) {
  const [orden, setOrden] = useState<{ col: number; desc: boolean } | null>(null);
  const o = v.opciones;
  const colMuestra = o.medidaMuestra ? res.columnas.findIndex(c => c.nombre === o.medidaMuestra) : -1;
  const visibles = res.columnas.map((c, i) => ({ ...c, i })).filter(c => c.rol === "dimension" || v.valores.includes(c.nombre) || c.i === colMuestra);
  const dims = res.columnas.filter(c => c.rol === "dimension").length;

  // Las filas con muestra insuficiente van al final, en gris y sin color.
  const poca = (f: unknown[]) => o.muestraMinima > 0 && colMuestra >= 0 && (typeof f[colMuestra] !== "number" || (f[colMuestra] as number) < o.muestraMinima);

  const filas = useMemo(() => {
    const l = [...res.filas];
    l.sort((a, b) => {
      const pa = poca(a) ? 1 : 0, pb = poca(b) ? 1 : 0;
      if (pa !== pb) return pa - pb;
      if (!orden) return 0;
      const x = a[orden.col], y = b[orden.col];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "es", { numeric: true });
      return orden.desc ? -c : c;
    });
    return l;
  }, [res, orden, o.muestraMinima, colMuestra]); // eslint-disable-line react-hooks/exhaustive-deps

  const medidas = visibles.filter(c => c.rol !== "dimension" && c.i !== colMuestra);
  const hayPorcentajes = medidas.some(c => formatoDe(c.nombre) === "porcentaje");
  const estadisticas = new Map(visibles.filter(c => c.rol !== "dimension").map(c => {
    const nums = res.filas.filter(f => !poca(f)).map(f => f[c.i]).filter((x): x is number => typeof x === "number").sort((a, b) => a - b);
    const maxAbs = Math.max(0, ...res.filas.map(f => (typeof f[c.i] === "number" ? Math.abs(f[c.i] as number) : 0)));
    return [c.i, { nums, maxAbs }] as const;
  }));
  // Color en las columnas de porcentaje (si no hay ninguna, en todas); barras de datos en las demás.
  const coloreable = (c: { nombre: string; i: number }) => c.i !== colMuestra && (!hayPorcentajes || formatoDe(c.nombre) === "porcentaje");
  const conColor = (c: { nombre: string; i: number }) => (o.calorColumnas || o.semaforo) && coloreable(c);
  const conBarra = (c: { nombre: string; i: number }) => o.barrasDatos && formatoDe(c.nombre) !== "porcentaje" && !conColor(c);
  const puntoDe = (f: unknown[]): Valor[] => res.columnas.slice(0, dims).map((c, i) => ({ campo: c.nombre, valor: claveValor(f[i]) }));

  // Cabeceras cortas («Motivo»), salvo que dos columnas se llamen igual.
  const cortos = visibles.map(c => (c.rol === "dimension" ? rotulo(c.nombre) : c.nombre));
  // El «%» no se queda solo en una línea cuando la cabecera parte en dos.
  const encabezado = (k: number) => (cortos.filter(x => x === cortos[k]).length > 1 ? visibles[k].nombre : cortos[k]).replace(/^% /, "% ");

  return (
    <div className="tabla-scroll">
      <table className="datos tabla-visual">
        <thead><tr>{visibles.map((c, k) => (
          <th key={c.i} aria-sort={orden?.col === c.i ? (orden.desc ? "descending" : "ascending") : "none"} className={c.rol === "dimension" ? "" : "num"}>
            <button type="button" className="orden" title={`Ordenar por ${c.nombre}`} onClick={() => setOrden(orden?.col === c.i ? { col: c.i, desc: !orden.desc } : { col: c.i, desc: c.rol !== "dimension" })}>
              {encabezado(k)}<span aria-hidden="true" className="flecha-orden">{" "}{orden?.col === c.i ? (orden.desc ? "↓" : "↑") : "↕"}</span>
            </button>
          </th>
        ))}</tr></thead>
        <tbody>
          {filas.map((f, k) => {
            const punto = puntoDe(f);
            const pulsable = dims > 0;
            return (
              <tr key={k} className={`${poca(f) ? "poca-muestra" : ""} ${pulsable ? `pulsable ${interaccion.estado(punto)}` : ""}`}
                tabIndex={pulsable ? 0 : undefined}
                onClick={pulsable ? e => interaccion.alPulsar(punto, e.ctrlKey || e.metaKey) : undefined}
                onKeyDown={pulsable ? e => { if (e.key === "Enter") interaccion.alPulsar(punto, e.ctrlKey || e.metaKey); } : undefined}>
                {visibles.map(c => {
                  const x = f[c.i];
                  if (c.rol === "dimension") return <td key={c.i}>{x === null ? <span className="suave">(vacío)</span> : String(x)}</td>;
                  const e = estadisticas.get(c.i)!;
                  const sentido = o.sentidos[c.nombre] ?? o.sentido;
                  const pintar = !poca(f) && conColor(c) && typeof x === "number";
                  const tono = pintar && o.calorColumnas ? tonoCalor(x, e.nums[0], e.nums[e.nums.length - 1], sentido) : null;
                  const nivel = pintar && !o.calorColumnas ? nivelSemaforo(x, e.nums, sentido) : null;
                  return (
                    <td key={c.i} className={`num ${tono === null ? "" : `calor-${tono}`} ${nivel ? `semaforo-${nivel}` : ""}`}>
                      {conBarra(c) && typeof x === "number" && e.maxAbs > 0 && <span className="barra-dato" style={{ width: `${(Math.abs(x) / e.maxAbs) * 100}%` }} />}
                      <span className="valor-celda">{nivel && <span aria-hidden="true" className="icono-semaforo">{ICONO[nivel]} </span>}{x === null ? <span className="suave">n/d</span> : formatear(x, formatoDe(c.nombre))}</span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
        {res.total && (
          <tfoot><tr className="total">{visibles.map((c, k) => (
            <td key={c.i} className={c.rol === "dimension" ? "" : "num"}><b>{c.rol === "dimension" ? (k === 0 ? "Total" : "") : res.total![c.i] === null ? "n/d" : formatear(res.total![c.i], formatoDe(c.nombre))}</b></td>
          ))}</tr></tfoot>
        )}
      </table>
    </div>
  );
}
