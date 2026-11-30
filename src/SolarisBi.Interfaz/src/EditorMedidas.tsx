import { useRef, useState } from "react";
import { api, type Catalogo, type DefinicionModelo, type Medida, type ValidacionMedida } from "./api";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");
const FORMATOS: [string, string][] = [["numero", "Número"], ["entero", "Entero"], ["porcentaje", "Porcentaje"], ["moneda", "Moneda"]];

type Props = { id: number; def: DefinicionModelo; cambiar: (d: DefinicionModelo) => void; catalogo: Catalogo | null; puedeEditar: boolean };

export function EditorMedidas({ id, def, cambiar, catalogo, puedeEditar }: Props) {
  const [sel, setSel] = useState<number>(def.medidas.length ? 0 : -1);
  const [res, setRes] = useState<ValidacionMedida | null>(null);
  const [error, setError] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);

  const medida = sel >= 0 ? def.medidas[sel] : undefined;
  const set = (p: Partial<Medida>) => { if (sel < 0) return; setRes(null); cambiar({ ...def, medidas: def.medidas.map((m, i) => i === sel ? { ...m, ...p } : m) }); };

  function nueva() {
    let n = "Medida nueva", k = 2;
    while (def.medidas.some(m => m.nombre.toLowerCase() === n.toLowerCase())) n = `Medida nueva ${k++}`;
    cambiar({ ...def, medidas: [...def.medidas, { nombre: n, expresion: "SUM(Tabla[Columna])", formato: "numero" }] });
    setSel(def.medidas.length); setRes(null);
  }

  function quitar() {
    if (!medida || !confirm(`¿Quitar la medida «${medida.nombre}»?`)) return;
    cambiar({ ...def, medidas: def.medidas.filter((_, i) => i !== sel) });
    setSel(-1); setRes(null);
  }

  async function validar() {
    if (!medida) return;
    setError(""); setRes(null);
    try { setRes(await api.validarMedida(id, medida.expresion, medida.nombre, def)); } catch (x) { setError(msj(x)); }
  }

  /** Inserta texto en la posición del cursor del editor. */
  function insertar(texto: string) {
    if (!medida) return;
    const a = area.current; const ex = medida.expresion;
    const ini = a?.selectionStart ?? ex.length, fin = a?.selectionEnd ?? ex.length;
    set({ expresion: ex.slice(0, ini) + texto + ex.slice(fin) });
    requestAnimationFrame(() => { a?.focus(); a?.setSelectionRange(ini + texto.length, ini + texto.length); });
  }

  const campos = (catalogo?.tablas ?? []).filter(t => t.cargada).flatMap(t => t.columnas.map(c => `${t.nombre.includes(" ") ? `'${t.nombre}'` : t.nombre}[${c.nombre}]`));
  const aviso = res && !res.valida && res.posicion != null && medida ? medida.expresion : null;

  return (
    <div className="cols-tablas">
      <div className="tarjeta">
        <h2>Medidas ({def.medidas.length})</h2>
        <ul className="lista-objetos">
          {def.medidas.map((m, i) => (
            <li key={i}><button className={`objeto ${sel === i ? "activo" : ""}`} onClick={() => { setSel(i); setRes(null); }}>{m.nombre}</button></li>
          ))}
        </ul>
        {puedeEditar && <p><button className="btn principal" onClick={nueva}>Nueva medida</button></p>}
        <details className="seccion">
          <summary>Funciones disponibles</summary>
          <p className="suave">Agregaciones: SUM, AVERAGE, MIN, MAX, COUNT, DISTINCTCOUNT, COUNTROWS. Contexto: CALCULATE(medida, filtros…), ALL(tabla o columna).
            Otras: {(catalogo?.funciones ?? []).filter(f => !["SUM", "AVERAGE", "MIN", "MAX", "COUNT", "DISTINCTCOUNT", "COUNTROWS", "CALCULATE", "ALL", "REMOVEFILTERS"].includes(f)).join(", ")}.</p>
          <p className="suave">Ejemplo: <code>DIVIDE([Importe], CALCULATE([Importe], ALL(Agentes)))</code> es el peso de cada agente sobre el total.</p>
        </details>
      </div>

      <div className="tarjeta">
        {error && <div className="aviso error" role="alert">{error}</div>}
        {!medida ? <p className="suave">Elige una medida o crea una nueva.</p> : (
          <>
            <div className="cols-2">
              <div className="campo"><label htmlFor="med-nombre">Nombre</label>
                <input id="med-nombre" value={medida.nombre} disabled={!puedeEditar} maxLength={80} onChange={e => set({ nombre: e.target.value })} /></div>
              <div className="campo"><label htmlFor="med-formato">Formato</label>
                <select id="med-formato" value={medida.formato} disabled={!puedeEditar} onChange={e => set({ formato: e.target.value })}>
                  {FORMATOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
            </div>
            <div className="campo"><label htmlFor="med-exp">Expresión</label>
              <textarea id="med-exp" ref={area} rows={6} spellCheck={false} className="codigo" value={medida.expresion} disabled={!puedeEditar}
                onChange={e => set({ expresion: e.target.value })} /></div>
            {puedeEditar && (
              <div className="insertar">
                <select aria-label="Insertar campo" value="" onChange={e => { if (e.target.value) insertar(e.target.value); }}>
                  <option value="">Insertar campo…</option>{campos.map(c => <option key={c}>{c}</option>)}</select>{" "}
                <select aria-label="Insertar medida" value="" onChange={e => { if (e.target.value) insertar(`[${e.target.value}]`); }}>
                  <option value="">Insertar medida…</option>{def.medidas.filter((_, i) => i !== sel).map(m => <option key={m.nombre}>{m.nombre}</option>)}</select>{" "}
                <select aria-label="Insertar función" value="" onChange={e => { if (e.target.value) insertar(e.target.value + "("); }}>
                  <option value="">Insertar función…</option>{(catalogo?.funciones ?? []).map(f => <option key={f}>{f}</option>)}</select>
                {campos.length === 0 && <small className="suave"> Los campos aparecen cuando el modelo tiene datos cargados.</small>}
              </div>
            )}
            <p>
              <button className="btn" onClick={validar}>Validar</button>{" "}
              {puedeEditar && <button className="btn" onClick={quitar}>Quitar medida</button>}
            </p>
            {res && (res.valida
              ? <div className="aviso ok" role="status">La expresión es válida{catalogo?.cargado ? "" : " (sin datos cargados solo se comprueban la sintaxis, las funciones y las medidas citadas)"}.</div>
              : (
                <div className="aviso error" role="alert">
                  {res.mensaje}{res.posicion != null ? ` (posición ${res.posicion})` : ""}
                  {aviso && <pre className="codigo marca">{aviso}{"\n"}{" ".repeat(Math.min(res.posicion ?? 0, 200))}^</pre>}
                </div>
              ))}
          </>
        )}
      </div>
    </div>
  );
}
