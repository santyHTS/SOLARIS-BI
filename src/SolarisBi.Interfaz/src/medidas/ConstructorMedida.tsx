import { esFecha, esNumero } from "../editor/pozos";
import {
  AGREGACIONES, COMPARADORES, formulaDe, OPERADORES, pideNumero, queFalta, terminoVacio, valorVacio,
  type Comparador, type ComparadorSi, type Condicion, type Operador, type Receta, type Termino, type Valor,
} from "./receta";
import { SelectorBuscable, type Opcion } from "./SelectorBuscable";

/** Un campo del modelo con su tipo de dato. */
export type CampoModelo = { campo: string; tabla: string; columna: string; tipo: string };

type Contexto = {
  campos: CampoModelo[]; tablas: string[]; medidas: string[]; parametros: string[];
  /** Los valores que tiene un campo en los datos, para elegirlos en una condición. */
  valoresDe: (campo: string) => Promise<string[]>;
};
type Props = Contexto & { receta: Receta; cambiar: (r: Receta) => void };

const Ficha = ({ c }: { c?: CampoModelo }) => (c ? <span className="ficha-campo">{c.columna}<small>{c.tabla}</small></span> : null);
const opcionesCampo = (campos: CampoModelo[]): Opcion[] => campos.map(c => ({ valor: c.campo, etiqueta: c.columna, grupo: c.tabla }));

/** Qué es un término, para su desplegable: una agregación, una medida, un número o un parámetro. */
const claseDe = (t: Termino) => (t.tipo === "agregado" ? t.agregacion : t.tipo === "medida" ? "medida" : t.valor.tipo === "parametro" ? "parametro" : "numero");
function conClase(t: Termino, k: string): Termino {
  const condiciones = t.tipo === "valor" ? [] : t.condiciones, ignorar = t.tipo === "valor" ? [] : t.ignorar;
  if (k === "medida") return { tipo: "medida", nombre: "", condiciones, ignorar };
  if (k === "numero") return valorVacio();
  if (k === "parametro") return { tipo: "valor", valor: { tipo: "parametro", nombre: "" } };
  const agregacion = k as Extract<Termino, { tipo: "agregado" }>["agregacion"];
  const mismoCampo = t.tipo === "agregado" && (t.agregacion === "filas") === (agregacion === "filas");
  return { tipo: "agregado", agregacion, campo: mismoCampo ? t.campo : "", condiciones, ignorar };
}

/** El valor de una condición: de la lista de valores del campo, un número, una fecha o un parámetro. */
function ValorCondicion({ c, campo, cambiar, ctx }: { c: Condicion; campo?: CampoModelo; cambiar: (v: Valor[]) => void; ctx: Contexto }) {
  const numero = !!campo && esNumero(campo.tipo), fecha = !!campo && esFecha(campo.tipo);
  const cargar = () => ctx.valoresDe(c.campo).then(vs => vs.map(v => ({ valor: v, etiqueta: v })));
  const dato = (texto: string): Valor => ({ tipo: "dato", texto, numero });
  if (!c.campo) return <span className="suave">elige primero el campo</span>;
  if (c.op === "en")
    return (
      <span className="valores-elegidos">
        {c.valores.map((v, i) => (
          <span key={i} className="ficha-valor">{v.tipo === "dato" ? v.texto : v.nombre}
            <button type="button" aria-label="Quitar este valor" onClick={() => cambiar(c.valores.filter((_, j) => j !== i))}>✕</button></span>
        ))}
        <SelectorBuscable key={c.campo} valor="" opciones={[]} cargar={cargar} marcador="+ valor" etiqueta="Añadir un valor"
          alElegir={x => { if (!c.valores.some(v => v.tipo === "dato" && v.texto === x)) cambiar([...c.valores, dato(x)]); }} />
      </span>
    );
  const v = c.valores[0];
  const modo = v?.tipo === "parametro" ? "parametro" : "dato";
  return (
    <span className="valor-condicion">
      {numero && ctx.parametros.length > 0 && (
        <select aria-label="Qué se compara" value={modo} onChange={e => cambiar([e.target.value === "parametro" ? { tipo: "parametro", nombre: "" } : dato("")])}>
          <option value="dato">un número</option><option value="parametro">un parámetro</option>
        </select>
      )}
      {modo === "parametro"
        ? <select aria-label="Parámetro" value={v?.tipo === "parametro" ? v.nombre : ""} onChange={e => cambiar([{ tipo: "parametro", nombre: e.target.value }])}>
            <option value="">— parámetro —</option>{ctx.parametros.map(p => <option key={p}>{p}</option>)}</select>
        : numero ? <input type="number" step="any" aria-label="Número" className="numero-condicion" value={v?.tipo === "dato" ? v.texto : ""} onChange={e => cambiar([dato(e.target.value)])} />
        : fecha ? <input type="date" aria-label="Fecha" value={v?.tipo === "dato" ? v.texto : ""} onChange={e => cambiar([{ tipo: "dato", texto: e.target.value, numero: false }])} />
        : <SelectorBuscable key={c.campo} valor={v?.tipo === "dato" ? v.texto : ""} opciones={v?.tipo === "dato" && v.texto ? [{ valor: v.texto, etiqueta: v.texto }] : []}
            cargar={cargar} marcador="elige el valor" etiqueta="Valor" alElegir={x => cambiar([dato(x)])} />}
    </span>
  );
}

/** Un cálculo: «Suma de» + un campo (o una medida, un número, un parámetro), con sus condiciones. */
function EditorTermino({ t, cambiar, quitar, ctx }: { t: Termino; cambiar: (t: Termino) => void; quitar?: () => void; ctx: Contexto }) {
  const campo = (x: string) => ctx.campos.find(c => c.campo === x);
  const conFiltros = t.tipo !== "valor";
  const ponerCondicion = (i: number, c: Condicion) => conFiltros && cambiar({ ...t, condiciones: t.condiciones.map((x, j) => (j === i ? c : x)) });
  return (
    <div className="termino">
      <div className="termino-linea">
        <select className="termino-tipo" aria-label="Qué calcular" value={claseDe(t)} onChange={e => cambiar(conClase(t, e.target.value))}>
          {AGREGACIONES.map(([k, texto]) => <option key={k} value={k}>{texto}</option>)}
          <option value="medida">Una medida</option><option value="numero">Un número</option>
          {ctx.parametros.length > 0 && <option value="parametro">Un parámetro</option>}
        </select>
        {t.tipo === "agregado" && t.agregacion === "filas" && (
          <SelectorBuscable valor={t.campo} opciones={ctx.tablas.map(x => ({ valor: x, etiqueta: x }))} marcador="elige la tabla" etiqueta="Tabla"
            ficha={<span className="ficha-campo">{t.campo}<small>tabla</small></span>} alElegir={x => cambiar({ ...t, campo: x })} />
        )}
        {t.tipo === "agregado" && t.agregacion !== "filas" && (
          <SelectorBuscable valor={t.campo} opciones={opcionesCampo(pideNumero(t.agregacion) ? ctx.campos.filter(c => esNumero(c.tipo)) : ctx.campos)}
            marcador="elige el campo" etiqueta="Campo" ficha={<Ficha c={campo(t.campo)} />} alElegir={x => cambiar({ ...t, campo: x })} />
        )}
        {t.tipo === "medida" && (
          <SelectorBuscable valor={t.nombre} opciones={ctx.medidas.map(m => ({ valor: m, etiqueta: m }))} marcador="elige la medida" etiqueta="Medida"
            ficha={<span className="ficha-medida">{t.nombre}</span>} alElegir={x => cambiar({ ...t, nombre: x })} />
        )}
        {t.tipo === "valor" && t.valor.tipo === "parametro" && (
          <select aria-label="Parámetro" value={t.valor.nombre} onChange={e => cambiar({ tipo: "valor", valor: { tipo: "parametro", nombre: e.target.value } })}>
            <option value="">— parámetro —</option>{ctx.parametros.map(p => <option key={p}>{p}</option>)}</select>
        )}
        {t.tipo === "valor" && t.valor.tipo === "dato" && (
          <input type="number" step="any" aria-label="Número" className="numero-condicion" value={t.valor.texto}
            onChange={e => cambiar({ tipo: "valor", valor: { tipo: "dato", texto: e.target.value, numero: true } })} />
        )}
        {quitar && <button type="button" className="quitar" aria-label="Quitar este cálculo" title="Quitar" onClick={quitar}>✕</button>}
      </div>

      {conFiltros && t.condiciones.map((c, i) => (
        <div key={i} className="condicion">
          <span className="rotulo-condicion">{i === 0 ? "solo donde" : "y"}</span>
          <SelectorBuscable valor={c.campo} opciones={opcionesCampo(ctx.campos)} marcador="elige el campo" etiqueta="Campo de la condición"
            ficha={<Ficha c={campo(c.campo)} />} alElegir={x => ponerCondicion(i, { ...c, campo: x, valores: [] })} />
          <select aria-label="Comparación" value={c.op} onChange={e => ponerCondicion(i, { ...c, op: e.target.value as Comparador, valores: [] })}>
            {COMPARADORES.map(([k, texto]) => <option key={k} value={k}>{texto}</option>)}
          </select>
          <ValorCondicion c={c} campo={campo(c.campo)} ctx={ctx} cambiar={valores => ponerCondicion(i, { ...c, valores })} />
          <button type="button" className="quitar" aria-label="Quitar la condición" title="Quitar" onClick={() => cambiar({ ...t, condiciones: t.condiciones.filter((_, j) => j !== i) })}>✕</button>
        </div>
      ))}
      {conFiltros && t.ignorar.map((x, i) => (
        <div key={`i${i}`} className="condicion">
          <span className="rotulo-condicion">sin filtrar por</span><span className="ficha-campo">{x}<small>tabla</small></span>
          <button type="button" className="quitar" aria-label="Volver a filtrar por esta tabla" title="Quitar" onClick={() => cambiar({ ...t, ignorar: t.ignorar.filter((_, j) => j !== i) })}>✕</button>
        </div>
      ))}
      {conFiltros && (
        <div className="termino-acciones">
          <button type="button" className="enlace" onClick={() => cambiar({ ...t, condiciones: [...t.condiciones, { campo: "", op: "=", valores: [] }] })}>+ Condición</button>
          <SelectorBuscable valor="" opciones={ctx.tablas.filter(x => !t.ignorar.includes(x)).map(x => ({ valor: x, etiqueta: x }))} marcador="+ Sin filtrar por…"
            etiqueta="Tabla cuyos filtros no cuentan" className="como-enlace" alElegir={x => cambiar({ ...t, ignorar: [...t.ignorar, x] })} />
        </div>
      )}
    </div>
  );
}

/**
 * Construir una medida eligiendo: «Suma de» + un campo, condiciones («solo donde…»), otros cálculos unidos con ÷ × + −
 * o «Si… entonces… si no…». Debajo se ve la fórmula en español que sale.
 */
export function ConstructorMedida(p: Props) {
  const r = p.receta;
  const ctx: Contexto = p;
  const formula = formulaDe(r);
  const falta = queFalta(r);
  const forma = (f: Receta["forma"]) => {
    if (f === r.forma) return;
    p.cambiar(r.forma === "calculo"
      ? { forma: "si", a: r.partes[0], op: ">", b: valorVacio(), entonces: valorVacio(), sino: valorVacio() }
      : { forma: "calculo", partes: [r.a], operadores: [] });
  };
  return (
    <div className="constructor-medida">
      <div className="selector-segmentos" role="group" aria-label="Tipo de medida">
        <button type="button" aria-pressed={r.forma === "calculo"} onClick={() => forma("calculo")}>Cálculo</button>
        <button type="button" aria-pressed={r.forma === "si"} onClick={() => forma("si")}>Si… entonces…</button>
      </div>

      {r.forma === "calculo" ? (
        <>
          {r.partes.map((t, i) => (
            <div key={i} className="paso-calculo">
              {i > 0 && (
                <select className="operador" aria-label="Operación" value={r.operadores[i - 1]}
                  onChange={e => p.cambiar({ ...r, operadores: r.operadores.map((o, j) => (j === i - 1 ? e.target.value as Operador : o)) })}>
                  {OPERADORES.map(([k, s, texto]) => <option key={k} value={k}>{s} {texto}</option>)}
                </select>
              )}
              <EditorTermino t={t} ctx={ctx} cambiar={x => p.cambiar({ ...r, partes: r.partes.map((y, j) => (j === i ? x : y)) })}
                quitar={r.partes.length > 1 ? () => p.cambiar({
                  ...r, partes: r.partes.filter((_, j) => j !== i), operadores: r.operadores.filter((_, j) => j !== Math.max(0, i - 1)),
                }) : undefined} />
            </div>
          ))}
          <button type="button" className="btn compacto" onClick={() => p.cambiar({ ...r, partes: [...r.partes, terminoVacio()], operadores: [...r.operadores, "/"] })}>
            + Operación (÷ × + −)</button>
        </>
      ) : (
        <>
          <div className="paso-calculo"><span className="rotulo-si">Si</span><EditorTermino t={r.a} ctx={ctx} cambiar={a => p.cambiar({ ...r, a })} /></div>
          <div className="paso-calculo">
            <select className="operador" aria-label="Comparación" value={r.op} onChange={e => p.cambiar({ ...r, op: e.target.value as ComparadorSi })}>
              {COMPARADORES.filter(c => c[0] !== "en").map(([k, texto]) => <option key={k} value={k}>{texto}</option>)}
            </select>
            <EditorTermino t={r.b} ctx={ctx} cambiar={b => p.cambiar({ ...r, b })} />
          </div>
          <div className="paso-calculo"><span className="rotulo-si">entonces</span><EditorTermino t={r.entonces} ctx={ctx} cambiar={entonces => p.cambiar({ ...r, entonces })} /></div>
          {r.sino
            ? <div className="paso-calculo"><span className="rotulo-si">si no</span><EditorTermino t={r.sino} ctx={ctx} cambiar={sino => p.cambiar({ ...r, sino })} quitar={() => p.cambiar({ ...r, sino: null })} /></div>
            : <button type="button" className="enlace" onClick={() => p.cambiar({ ...r, sino: valorVacio() })}>+ Si no…</button>}
        </>
      )}

      <p className={`constructor-resultado ${formula ? "" : "incompleto"}`} role="status">
        {formula ? <>Fórmula: <code>{formula}</code></> : falta}
      </p>
    </div>
  );
}
