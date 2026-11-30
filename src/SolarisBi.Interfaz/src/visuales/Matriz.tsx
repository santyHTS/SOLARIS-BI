import { Fragment } from "react";
import type { ConsultaModelo, ResultadoConsulta } from "../api";
import { useConsulta, type Interaccion } from "./comun";
import { claveValor } from "./consulta";
import { formatear } from "./formato";
import type { Valor, Visual } from "./tipos";

type Props = {
  modeloId: number; version: string; v: Visual; consulta: ConsultaModelo; res: ResultadoConsulta;
  formatoDe: (m: string) => string | undefined; interaccion: Interaccion;
};

const MAX_COLUMNAS = 40;
const clave = (l: (string | null)[]) => JSON.stringify(l);

/** Indexa un resultado por (valores de las dimensiones de fila, valor de la columna). */
function indexar(r: ResultadoConsulta | null, nFilas: number, conColumna: boolean) {
  const m = new Map<string, unknown[]>();
  if (!r) return m;
  const dims = r.columnas.filter(c => c.rol === "dimension").length;
  for (const f of r.filas) {
    const fila = f.slice(0, nFilas).map(claveValor);
    const col = conColumna ? claveValor(f[nFilas]) : null;
    m.set(clave([...fila, col]), f.slice(dims));
  }
  return m;
}

/**
 * Matriz. Los totales y subtotales NO se suman aquí: se piden al motor con menos dimensiones, así son correctos
 * también para medidas que no se pueden sumar (porcentajes, promedios, distintos).
 */
export function Matriz({ modeloId, version, v, consulta, res, formatoDe, interaccion }: Props) {
  const filasDim = v.categorias.filter(c => c !== v.serie);
  const nf = filasDim.length;
  const conSubtotales = v.opciones.subtotales && nf >= 2;
  const con = (dimensiones: string[]): ConsultaModelo => ({ ...consulta, dimensiones, limite: 20000 });
  const totFilas = useConsulta(modeloId, con(filasDim), version);
  const totColumnas = useConsulta(modeloId, con([v.serie]), version);
  const general = useConsulta(modeloId, con([]), version);
  const subColumnas = useConsulta(modeloId, conSubtotales ? con([filasDim[0], v.serie]) : null, version);
  const subTotal = useConsulta(modeloId, conSubtotales ? con([filasDim[0]]) : null, version);

  const todas = [...new Set(res.filas.map(f => claveValor(f[nf])))].sort((a, b) => String(a ?? "￿").localeCompare(String(b ?? "￿"), "es", { numeric: true }));
  const columnas = todas.slice(0, MAX_COLUMNAS);
  const filas: (string | null)[][] = [];
  const vistas = new Set<string>();
  for (const f of res.filas) {
    const k = f.slice(0, nf).map(claveValor);
    if (!vistas.has(clave(k))) { vistas.add(clave(k)); filas.push(k); }
  }

  const celdas = indexar(res, nf, true);
  const porFila = indexar(totFilas.res, nf, false);
  const porColumna = indexar(totColumnas.res, 0, true);
  const subCel = indexar(subColumnas.res, 1, true);
  const subFil = indexar(subTotal.res, 1, false);
  const medidas = v.valores;
  const varias = medidas.length > 1;

  // Mapa de calor: escala por medida sobre las celdas (sin totales).
  const rangos = medidas.map((_, j) => {
    const n = res.filas.map(f => f[nf + 1 + j]).filter((x): x is number => typeof x === "number");
    return n.length ? [Math.min(...n), Math.max(...n)] : [0, 0];
  });
  const calor = (x: unknown, j: number) => {
    if (!v.opciones.calor || typeof x !== "number") return "";
    const [lo, hi] = rangos[j];
    const t = hi === lo ? 0.5 : (x - lo) / (hi - lo);
    return `calor-${Math.min(5, Math.floor((v.opciones.sentido === "mayor" ? t : 1 - t) * 6))}`;
  };

  const celdasDe = (valores: unknown[] | undefined, extra: string, conCalor: boolean, punto?: Valor[]) =>
    medidas.map((m, j) => (
      <td key={`${extra}-${j}`} className={`num ${extra} ${conCalor ? calor(valores?.[j], j) : ""} ${punto ? `pulsable ${interaccion.estado(punto)}` : ""}`}
        onClick={punto && valores ? e => interaccion.alPulsar(punto, e.ctrlKey || e.metaKey) : undefined}>
        {formatear(valores?.[j], formatoDe(m))}
      </td>
    ));

  const puntoFila = (f: (string | null)[]): Valor[] => f.map((valor, i) => ({ campo: filasDim[i], valor }));
  const subtotal = (grupo: string | null) => (
    <tr className="subtotal">
      <th scope="row" colSpan={nf}>Subtotal {grupo ?? "(vacío)"}</th>
      {columnas.map((c, i) => <Fragment key={i}>{celdasDe(subCel.get(clave([grupo, c])), `s${i}`, false)}</Fragment>)}
      {celdasDe(subFil.get(clave([grupo, null])), "col-total", false)}
    </tr>
  );

  return (
    <>
      {todas.length > MAX_COLUMNAS && <p className="aviso atencion">Se muestran {MAX_COLUMNAS} de {todas.length} columnas. Añade un filtro o cambia el campo de columnas.</p>}
      {res.truncado && <p className="aviso atencion">La matriz supera las 20.000 celdas y está incompleta. Añade filtros.</p>}
      <div className="tabla-scroll">
        <table className="datos tabla-visual matriz">
          <thead>
            <tr>
              {filasDim.map(d => <th key={d} rowSpan={varias ? 2 : 1}>{d}</th>)}
              {columnas.map((c, i) => <th key={i} colSpan={medidas.length} className="num">{c ?? "(vacío)"}</th>)}
              <th colSpan={medidas.length} className="num col-total">Total</th>
            </tr>
            {varias && <tr>{[...columnas, "__total"].map((_, i) => medidas.map(m => <th key={`${i}-${m}`} className="num">{m}</th>))}</tr>}
          </thead>
          <tbody>
            {filas.map((f, i) => {
              const finDeGrupo = conSubtotales && (i === filas.length - 1 || filas[i + 1][0] !== f[0]);
              return (
                <Fragment key={clave(f)}>
                  <tr>
                    {f.map((x, j) => {
                      const repetido = i > 0 && f.slice(0, j + 1).every((y, k) => filas[i - 1][k] === y) && j < nf - 1;
                      const p = puntoFila(f.slice(0, j + 1));
                      return <th key={j} scope="row" className={`pulsable ${interaccion.estado(p)}`} tabIndex={0}
                        onClick={e => interaccion.alPulsar(p, e.ctrlKey || e.metaKey)} onKeyDown={e => { if (e.key === "Enter") interaccion.alPulsar(p, false); }}>
                        {repetido ? <span className="oculto-visual">{x ?? "(vacío)"}</span> : x ?? "(vacío)"}</th>;
                    })}
                    {columnas.map((c, k) => <Fragment key={k}>{celdasDe(celdas.get(clave([...f, c])), `c${k}`, true, [...puntoFila(f), { campo: v.serie, valor: c }])}</Fragment>)}
                    {celdasDe(porFila.get(clave([...f, null])), "col-total", false)}
                  </tr>
                  {finDeGrupo && subtotal(f[0])}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="total">
              <th scope="row" colSpan={nf}>Total</th>
              {columnas.map((c, i) => <Fragment key={i}>{celdasDe(porColumna.get(clave([c])), `t${i}`, false)}</Fragment>)}
              {celdasDe(general.res?.filas[0], "col-total", false)}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
