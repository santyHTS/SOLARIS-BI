import { useEffect, useState } from "react";
import { api, type DefinicionModelo, type FiltroConsulta, type Medida, type ValidacionMedida } from "../api";
import { enEspanol } from "../medidas/espanol";
import { useConsulta } from "../visuales/comun";
import { formatear } from "../visuales/formato";
import {
  asistenteVacio, construirFormula, formatoSugerido, nombreSugerido, operandos, OPERACIONES, problemaNombre, referenciaCampo, usosDeMedida,
  type Asistente, type Operacion,
} from "./formulas";
import type { Informe } from "./informe";
import { esNumero, type Elemento } from "./pozos";

const FORMATOS: [string, string][] = [["numero", "Número"], ["entero", "Entero"], ["porcentaje", "Porcentaje"], ["moneda", "Moneda"]];

type Props = {
  modeloId: number; version: string; def: DefinicionModelo; elementos: Elemento[]; informe: Informe;
  /** La medida que se edita; null para crear una nueva. */
  existente: Medida | null;
  filtros: FiltroConsulta[];
  /** Guarda el modelo con la medida. Lanza si el servidor la rechaza. */
  aplicar: (medida: Medida, esNueva: boolean) => Promise<void>;
  cerrar: () => void;
};

/** Crear una medida (con asistente o a mano) o cambiar la fórmula de una que ya existe. */
export function EditorFormula({ modeloId, version, def, elementos, informe, existente, filtros, aplicar, cerrar }: Props) {
  const esNueva = !existente;
  const [a, setA] = useState<Asistente>(() => ({ ...asistenteVacio(), operacion: existente ? "libre" : "suma" }));
  const [texto, setTexto] = useState(enEspanol(existente?.expresion ?? ""));
  const [nombrePropio, setNombre] = useState<string | null>(existente?.nombre ?? null);
  const [formatoPropio, setFormato] = useState<string | null>(existente?.formato ?? null);
  const [validacion, setValidacion] = useState<{ para: string; r: ValidacionMedida } | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const lista = operandos(def.medidas.filter(m => m.nombre !== existente?.nombre), elementos);
  const expresion = a.operacion === "libre" ? texto : construirFormula(a, lista) ?? "";
  const nombre = nombrePropio ?? nombreSugerido(a, lista);
  const formato = formatoPropio ?? formatoSugerido(a.operacion);
  const medida: Medida = { ...existente, nombre: nombre.trim(), expresion, formato };
  const conEsta = { ...def, medidas: esNueva ? def.medidas : def.medidas.map(m => (m.nombre === existente.nombre ? medida : m)) };
  const malNombre = esNueva ? problemaNombre(nombre, def.medidas, def.tablas.map(t => t.nombre)) : null;
  const valida = validacion?.para === expresion && validacion.r.valida;

  // Se valida mientras se escribe, esperando un momento para no preguntar en cada tecla.
  useEffect(() => {
    if (!expresion.trim()) return;
    let vigente = true;
    const t = window.setTimeout(() => {
      api.validarMedida(modeloId, expresion, existente?.nombre, conEsta)
        .then(r => { if (vigente) setValidacion({ para: expresion, r }); })
        .catch(e => { if (vigente) setValidacion({ para: expresion, r: { valida: false, mensaje: e instanceof Error ? e.message : "No se pudo validar." } }); });
    }, 350);
    return () => { vigente = false; window.clearTimeout(t); };
  }, [modeloId, expresion]); // eslint-disable-line react-hooks/exhaustive-deps

  const muestra = useConsulta(modeloId, valida ? {
    dimensiones: [], filtros, orden: [], calculosRapidos: [], limite: 1, totalGeneral: false, medidas: [{ expresion, alias: "__muestra" }],
  } : null, version);

  const usos = existente ? usosDeMedida(informe, def.medidas, existente.nombre) : null;
  const campos = elementos.filter(e => e.clase === "campo");
  const numericos = a.operacion === "distintos" ? campos : campos.filter(e => esNumero(e.tipo));
  const poner = (p: Partial<Asistente>) => setA(x => ({ ...x, ...p }));

  /** Pasar a escribir a mano conserva lo que había construido el asistente. */
  function cambiarOperacion(operacion: Operacion) {
    if (operacion === "libre") setTexto(expresion);
    poner({ operacion });
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!valida || malNombre) return;
    setOcupado(true); setError("");
    try { await aplicar(medida, esNueva); cerrar(); }
    catch (x) { setError(x instanceof Error ? x.message : "No se pudo guardar."); setOcupado(false); }
  }

  return (
    <form className="editor-formula" onSubmit={guardar}>
      <h3>{esNueva ? "Crear medida" : `Editar «${existente.nombre}»`}</h3>
      <label className="campo">Operación
        <select value={a.operacion} onChange={e => cambiarOperacion(e.target.value as Operacion)}>
          {OPERACIONES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
      </label>

      {(a.operacion === "suma" || a.operacion === "promedio" || a.operacion === "minimo" || a.operacion === "maximo" || a.operacion === "distintos") && (
        <label className="campo">Campo
          <select value={a.columna} onChange={e => poner({ columna: e.target.value })}>
            <option value="">— elige —</option>{numericos.map(c => <option key={c.nombre} value={c.nombre}>{c.nombre}</option>)}
          </select>
        </label>
      )}
      {a.operacion === "filas" && (
        <label className="campo">Tabla
          <select value={a.tabla} onChange={e => poner({ tabla: e.target.value })}>
            <option value="">— elige —</option>{def.tablas.map(t => <option key={t.nombre}>{t.nombre}</option>)}
          </select>
        </label>
      )}
      {(a.operacion === "division" || a.operacion === "porcentaje") && (["numerador", "denominador"] as const).map(k => (
        <label key={k} className="campo">{k === "numerador" ? "Numerador" : "Denominador"}
          <select value={a[k]} onChange={e => poner({ [k]: e.target.value })}>
            <option value="">— elige —</option>{lista.map(o => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
          </select>
        </label>
      ))}

      {a.operacion === "libre" ? (
        <>
          <label className="campo">Fórmula
            <textarea className="codigo" rows={4} spellCheck={false} value={texto} onChange={e => setTexto(e.target.value)} />
          </label>
          <div className="insertar">
            <select aria-label="Insertar un campo en la fórmula" value="" onChange={e => { if (e.target.value) setTexto(t => t + referenciaCampo(e.target.value)); }}>
              <option value="">Insertar campo…</option>{campos.map(c => <option key={c.nombre}>{c.nombre}</option>)}
            </select>
            <select aria-label="Insertar una medida en la fórmula" value="" onChange={e => { if (e.target.value) setTexto(t => `${t}[${e.target.value}]`); }}>
              <option value="">Insertar medida…</option>{def.medidas.filter(m => m.nombre !== existente?.nombre).map(m => <option key={m.nombre}>{m.nombre}</option>)}
            </select>
          </div>
        </>
      ) : <p className="formula-armada"><code>{expresion || "Elige los datos para ver la fórmula."}</code></p>}

      <label className="campo">Nombre
        <input value={nombre} maxLength={80} disabled={!esNueva} onChange={e => setNombre(e.target.value)} />
        {!esNueva && <small className="suave">El nombre se cambia en la vista «Medidas».</small>}
      </label>
      <label className="campo">Formato
        <select value={formato} onChange={e => setFormato(e.target.value)}>{FORMATOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      </label>

      {validacion && validacion.para === expresion && !validacion.r.valida && <p className="aviso error" role="alert">{validacion.r.mensaje}</p>}
      {valida && (
        <p className="resultado-medida" role="status">
          <span>Resultado con los filtros actuales</span>
          <strong>{muestra.error ? "—" : muestra.res ? (muestra.res.filas[0]?.[0] == null ? "n/d" : formatear(muestra.res.filas[0][0], formato)) : "…"}</strong>
        </p>
      )}
      {usos && (usos.graficos > 0 || usos.medidas.length > 0) && (
        <p className="aviso atencion">
          La usan {usos.graficos} {usos.graficos === 1 ? "gráfico" : "gráficos"}{usos.medidas.length ? ` y las medidas ${usos.medidas.map(m => `«${m}»`).join(", ")}` : ""}: el cambio les afecta.
        </p>
      )}
      {malNombre && nombre !== "" && <p className="aviso error" role="alert">{malNombre}</p>}
      {error && <div className="aviso error" role="alert">{error.split("\n").map((l, i) => <div key={i}>{l}</div>)}</div>}
      <div className="editor-formula-pie">
        <button type="button" className="btn" onClick={cerrar} disabled={ocupado}>Cancelar</button>
        <button className="btn principal" disabled={ocupado || !valida || !!malNombre}>{ocupado ? "Guardando…" : esNueva ? "Crear" : "Aplicar"}</button>
      </div>
      <p className="suave panel-nota">Al confirmar se guarda el modelo (también sus otros cambios pendientes) y los gráficos se recalculan.</p>
    </form>
  );
}
