import { useState } from "react";
import { api, type Catalogo, type ConsultaModelo, type DefinicionModelo, type FiltroConsulta, type ResultadoConsulta } from "./api";

import { formatear } from "./visuales/formato";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");


const TIPOS_CALCULO: [string, string][] = [
  ["porcentajeTotal", "% del total"], ["acumulado", "Acumulado"], ["variacion", "Variación"],
  ["variacionPorcentual", "Variación %"], ["mediaMovil", "Media móvil"], ["ranking", "Ranking"],
];
const OPERADORES: [string, string][] = [
  ["en", "es uno de"], ["=", "="], ["<>", "≠"], [">", ">"], [">=", "≥"], ["<", "<"], ["<=", "≤"],
  ["entre", "entre"], ["contiene", "contiene"], ["empiezaCon", "empieza con"], ["vacio", "está vacío"], ["noVacio", "no está vacío"],
];

type Props = { id: number; def: DefinicionModelo; catalogo: Catalogo | null; cargado: boolean; sucio: boolean };

export function ConsultaPrueba({ id, def, catalogo, cargado, sucio }: Props) {
  const [dims, setDims] = useState<string[]>([]);
  const [meds, setMeds] = useState<string[]>([]);
  const [expr, setExpr] = useState({ expresion: "", alias: "" });
  const [exprs, setExprs] = useState<{ expresion: string; alias: string }[]>([]);
  const [filtros, setFiltros] = useState<FiltroConsulta[]>([]);
  const [nf, setNf] = useState({ campo: "", operador: "en", valores: "" });
  const [calcs, setCalcs] = useState<{ medida: string; tipo: string; ventana: number }[]>([]);
  const [nc, setNc] = useState({ medida: "", tipo: "porcentajeTotal", ventana: 3 });
  const [total, setTotal] = useState(false);
  const [limite, setLimite] = useState(100);
  const [res, setRes] = useState<ResultadoConsulta | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const campos = (catalogo?.tablas ?? []).filter(t => t.cargada).flatMap(t => t.columnas.map(c => `${t.nombre}[${c.nombre}]`));
  const formatoDe = (nombre: string) => def.medidas.find(m => m.nombre === nombre)?.formato;
  const nombresMedida = [...meds, ...exprs.map(e => e.alias || e.expresion)];

  async function ejecutar() {
    setError(""); setOcupado(true);
    const q: ConsultaModelo = {
      dimensiones: dims,
      medidas: [...meds.map(m => ({ medida: m })), ...exprs.map(e => ({ expresion: e.expresion, alias: e.alias || undefined }))],
      filtros, orden: [], limite, totalGeneral: total,
      calculosRapidos: calcs.map(c => ({ medida: c.medida, tipo: c.tipo, ventana: c.tipo === "mediaMovil" ? c.ventana : undefined })),
    };
    try { setRes(await api.consultar(id, q)); } catch (x) { setError(msj(x)); setRes(null); }
    setOcupado(false);
  }

  const quitar = <T,>(l: T[], i: number) => l.filter((_, j) => j !== i);

  if (!cargado) return <div className="aviso atencion">El modelo no tiene datos en memoria. Pulsa «Actualizar datos» (arriba) y espera a que termine.</div>;

  return (
    <div>
      {sucio && <div className="aviso atencion">Hay cambios sin guardar: la consulta se calcula con la última versión guardada del modelo.</div>}
      <div className="cols-2">
        <div className="tarjeta">
          <h2>Dimensiones (filas)</h2>
          <div className="etiquetas">{dims.map((d, i) => <button key={d} className="etiqueta quitable" onClick={() => setDims(quitar(dims, i))}>{d} ✕</button>)}</div>
          <select aria-label="Añadir dimensión" value="" onChange={e => { if (e.target.value && !dims.includes(e.target.value)) setDims([...dims, e.target.value]); }}>
            <option value="">Añadir dimensión…</option>{campos.map(c => <option key={c}>{c}</option>)}</select>

          <h2 className="seccion">Medidas</h2>
          <div className="etiquetas">{meds.map((m, i) => <button key={m} className="etiqueta quitable" onClick={() => setMeds(quitar(meds, i))}>{m} ✕</button>)}
            {exprs.map((m, i) => <button key={i} className="etiqueta quitable" onClick={() => setExprs(quitar(exprs, i))}>{m.alias || m.expresion} ✕</button>)}</div>
          <select aria-label="Añadir medida" value="" onChange={e => { if (e.target.value && !meds.includes(e.target.value)) setMeds([...meds, e.target.value]); }}>
            <option value="">Añadir medida del modelo…</option>{def.medidas.map(m => <option key={m.nombre}>{m.nombre}</option>)}</select>
          <div className="fila-paso seccion">
            <input aria-label="Expresión propia" placeholder="Medida rápida: SUM(Tabla[Col]) / COUNTROWS(Tabla)" value={expr.expresion} onChange={e => setExpr({ ...expr, expresion: e.target.value })} />
            <input aria-label="Alias de la medida rápida" placeholder="Nombre" value={expr.alias} onChange={e => setExpr({ ...expr, alias: e.target.value })} />
            <button className="btn" disabled={!expr.expresion.trim()} onClick={() => { setExprs([...exprs, expr]); setExpr({ expresion: "", alias: "" }); }}>Añadir</button>
          </div>
        </div>

        <div className="tarjeta">
          <h2>Filtros</h2>
          <ul className="lista-plana">{filtros.map((f, i) => (
            <li key={i}>{f.campo} {OPERADORES.find(o => o[0] === f.operador)?.[1]} {f.valores.join(", ")} <button className="btn" onClick={() => setFiltros(quitar(filtros, i))}>Quitar</button></li>
          ))}</ul>
          <div className="fila-paso">
            <select aria-label="Campo del filtro" value={nf.campo} onChange={e => setNf({ ...nf, campo: e.target.value })}><option value="">Campo…</option>{campos.map(c => <option key={c}>{c}</option>)}</select>
            <select aria-label="Operador" value={nf.operador} onChange={e => setNf({ ...nf, operador: e.target.value })}>{OPERADORES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
            <input aria-label="Valores separados por coma" placeholder="valor1, valor2" value={nf.valores} onChange={e => setNf({ ...nf, valores: e.target.value })} />
            <button className="btn" disabled={!nf.campo} onClick={() => { setFiltros([...filtros, { campo: nf.campo, operador: nf.operador, valores: nf.valores.split(",").map(s => s.trim()).filter(Boolean) }]); setNf({ campo: "", operador: "en", valores: "" }); }}>Añadir</button>
          </div>

          <h2 className="seccion">Cálculos rápidos</h2>
          <ul className="lista-plana">{calcs.map((c, i) => (
            <li key={i}>{TIPOS_CALCULO.find(t => t[0] === c.tipo)?.[1]} de {c.medida}{c.tipo === "mediaMovil" ? ` (${c.ventana})` : ""} <button className="btn" onClick={() => setCalcs(quitar(calcs, i))}>Quitar</button></li>
          ))}</ul>
          <div className="fila-paso">
            <select aria-label="Medida del cálculo" value={nc.medida} onChange={e => setNc({ ...nc, medida: e.target.value })}><option value="">Medida…</option>{nombresMedida.map(m => <option key={m}>{m}</option>)}</select>
            <select aria-label="Tipo de cálculo" value={nc.tipo} onChange={e => setNc({ ...nc, tipo: e.target.value })}>{TIPOS_CALCULO.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
            {nc.tipo === "mediaMovil" && <input aria-label="Ventana" type="number" min={2} max={365} value={nc.ventana} onChange={e => setNc({ ...nc, ventana: Number(e.target.value) })} />}
            <button className="btn" disabled={!nc.medida} onClick={() => setCalcs([...calcs, nc])}>Añadir</button>
          </div>
          <p className="suave">Acumulado, variación y media móvil se ordenan por la primera dimensión.</p>

          <div className="campo seccion"><label><input type="checkbox" checked={total} onChange={e => setTotal(e.target.checked)} /> Añadir fila de total general (recalculado, no sumado)</label></div>
          <div className="campo"><label htmlFor="cp-lim">Máximo de filas</label><input id="cp-lim" type="number" min={1} max={100000} value={limite} onChange={e => setLimite(Number(e.target.value))} /></div>
        </div>
      </div>

      <p><button className="btn principal" onClick={ejecutar} disabled={ocupado || (dims.length === 0 && meds.length + exprs.length === 0)}>{ocupado ? "Calculando…" : "Ejecutar consulta"}</button></p>
      {error && <div className="aviso error" role="alert">{error}</div>}
      {res && (
        <div className="tarjeta">
          <p className="suave">{res.filas.length.toLocaleString("es-ES")} filas · {res.milisegundos} ms{res.deCache ? " · de caché" : ""}{res.truncado ? " · hay más filas (sube el máximo)" : ""}</p>
          <div className="tabla-scroll">
            <table className="datos">
              <thead><tr>{res.columnas.map(c => <th key={c.nombre}>{c.nombre}</th>)}</tr></thead>
              <tbody>
                {res.filas.map((f, i) => (
                  <tr key={i}>{f.map((v, j) => {
                    const c = res.columnas[j];
                    return <td key={j} className={c.rol === "dimension" ? "" : "num"}>{v === null ? <span className="suave">∅</span> : c.rol === "dimension" ? String(v) : formatear(v, c.rol === "medida" ? formatoDe(c.nombre) : c.nombre.includes("%") || c.nombre.includes("porcentajeTotal") || c.nombre.includes("variacionPorcentual") ? "porcentaje" : undefined)}</td>;
                  })}</tr>
                ))}
                {res.total && <tr className="total">{res.total.map((v, j) => {
                  const c = res.columnas[j];
                  return <td key={j} className={c.rol === "dimension" ? "" : "num"}><b>{v === null ? "" : c.rol === "medida" ? formatear(v, formatoDe(c.nombre)) : String(v)}</b></td>;
                })}</tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
