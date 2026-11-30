import type { FiltroConsulta, Relacion } from "../api";
import { useConsulta } from "../visuales/comun";
import { claveValor, filtroCompleto, OPERADORES } from "../visuales/consulta";
import { filtrosQueAlcanzan } from "../visuales/pagina";
import { Desplegable } from "../visuales/Segmentacion";
import type { FiltroVisual, Visual } from "../visuales/tipos";
import { rotulo } from "./informe";
import { esFecha, esNumero, type Elemento } from "./pozos";

type Props = {
  modeloId: number; version: string; visual: Visual; elementos: Elemento[]; relaciones: Relacion[];
  filtrosPagina: FiltroConsulta[]; cambiar: (v: Visual) => void;
};

/** Filtros que solo afectan al gráfico seleccionado. Se suman a los de la página. */
export function FiltrosDelVisual({ modeloId, version, visual, elementos, relaciones, filtrosPagina, cambiar }: Props) {
  const filtros = visual.opciones.filtros;
  const campos = elementos.filter(e => e.clase === "campo");
  const poner = (l: FiltroVisual[]) => cambiar({ ...visual, opciones: { ...visual.opciones, filtros: l } });
  const uno = (i: number, p: Partial<FiltroVisual>) => poner(filtros.map((f, j) => (j === i ? { ...f, ...p } : f)));

  return (
    <div className="filtros-visual">
      {filtros.length === 0 && <p className="suave panel-nota">Este gráfico solo recibe los filtros de la página.</p>}
      {filtros.map((f, i) => {
        const tipo = campos.find(c => c.nombre === f.campo)?.tipo ?? "";
        const cuantos = OPERADORES.find(o => o[0] === f.operador)?.[2] ?? 1;
        const entrada = esFecha(tipo) ? "date" : esNumero(tipo) ? "number" : "text";
        const valor = (k: number) => (
          <input key={k} type={entrada} aria-label={`Valor ${cuantos === 2 ? k + 1 : ""} del filtro ${i + 1}`} value={f.valores[k] ?? ""}
            onChange={e => { const v = cuantos === 2 ? [f.valores[0] ?? "", f.valores[1] ?? ""] : [""]; v[k] = e.target.value; uno(i, { valores: v }); }} />
        );
        return (
          <fieldset key={i} className="filtro-visual">
            <legend>Filtro {i + 1}{filtroCompleto(f) ? "" : " · sin terminar"}</legend>
            <select aria-label={`Campo del filtro ${i + 1}`} value={f.campo} onChange={e => uno(i, { campo: e.target.value, valores: [] })}>
              <option value="">— campo —</option>{campos.map(c => <option key={c.nombre} value={c.nombre}>{c.nombre}</option>)}
            </select>
            <select aria-label={`Condición del filtro ${i + 1}`} value={f.operador} onChange={e => uno(i, { operador: e.target.value, valores: [] })}>
              {OPERADORES.map(o => <option key={o[0]} value={o[0]}>{o[1]}</option>)}
            </select>
            {f.campo && cuantos === "varios" && (
              <ValoresDeCampo modeloId={modeloId} version={version} campo={f.campo} filtros={filtrosQueAlcanzan(filtrosPagina, f.campo, relaciones)} elegidos={f.valores}
                cambiar={x => uno(i, x.includes(null) ? { operador: "vacio", valores: [] } : { valores: x as string[] })} />
            )}
            {f.campo && cuantos === 1 && valor(0)}
            {f.campo && cuantos === 2 && <div className="dos-valores">{valor(0)}{valor(1)}</div>}
            <button type="button" className="btn compacto" onClick={() => poner(filtros.filter((_, j) => j !== i))}>Quitar filtro</button>
          </fieldset>
        );
      })}
      <button type="button" className="btn" onClick={() => poner([...filtros, { campo: "", operador: "en", valores: [] }])}>+ Añadir filtro al gráfico</button>
    </div>
  );
}

function ValoresDeCampo({ modeloId, version, campo, filtros, elegidos, cambiar }: {
  modeloId: number; version: string; campo: string; filtros: FiltroConsulta[]; elegidos: string[]; cambiar: (v: (string | null)[]) => void;
}) {
  const datos = useConsulta(modeloId, { dimensiones: [campo], medidas: [], filtros, orden: [], calculosRapidos: [], limite: 1000, totalGeneral: false }, version);
  if (datos.error) return <p className="aviso error" role="alert">{datos.error}</p>;
  if (!datos.res) return <p className="suave panel-nota">Leyendo los valores…</p>;
  // Los valores ya elegidos se conservan aunque ahora no haya filas que los tengan.
  const res = { ...datos.res, filas: datos.res.filas.map(x => [claveValor(x[0])]) };
  return <Desplegable titulo={`Valores de ${rotulo(campo)}`} res={res} elegidos={elegidos} cambiar={cambiar} />;
}
