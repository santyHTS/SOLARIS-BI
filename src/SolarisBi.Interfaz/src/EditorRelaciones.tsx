import { useState } from "react";
import { api, type Catalogo, type DefinicionModelo, type EstadoActualizacion, type Relacion, type RelacionSugerida } from "./api";
import { claveRelacion as clave, DiagramaRelaciones } from "./diagrama/DiagramaRelaciones";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");

type Props = {
  id: number; def: DefinicionModelo; cambiar: (d: DefinicionModelo) => void;
  catalogo: Catalogo | null; estado: EstadoActualizacion | null; puedeEditar: boolean;
};

/** Las relaciones, como diagrama o como lista (la lista también se maneja entera con el teclado). */
export function EditorRelaciones(p: Props) {
  const [modo, setModo] = useState<"diagrama" | "lista">("diagrama");
  return (
    <div>
      <div className="selector-segmentos modo-relaciones" role="group" aria-label="Cómo ver las relaciones">
        <button type="button" aria-pressed={modo === "diagrama"} onClick={() => setModo("diagrama")}>Diagrama</button>
        <button type="button" aria-pressed={modo === "lista"} onClick={() => setModo("lista")}>Lista y sugerencias</button>
      </div>
      {modo === "diagrama" ? <DiagramaRelaciones {...p} /> : <ListaRelaciones {...p} />}
    </div>
  );
}

function ListaRelaciones({ id, def, cambiar, catalogo, estado, puedeEditar }: Props) {
  const [nueva, setNueva] = useState<Relacion>({ desdeTabla: "", desdeColumna: "", haciaTabla: "", haciaColumna: "", cardinalidad: "muchos-uno", direccion: "simple", activa: true });
  const [sugeridas, setSugeridas] = useState<RelacionSugerida[] | null>(null);
  const [error, setError] = useState("");

  // El estado (válida, huérfanas) es el de la última carga: se busca por la relación, no por la posición.
  const estados = new Map((estado?.relaciones ?? []).map(r => [clave(r), r]));
  const columnas = (t: string) => catalogo?.tablas.find(x => x.nombre === t)?.columnas.map(c => c.nombre) ?? [];

  const cambiarRel = (i: number, p: Partial<Relacion>) => cambiar({ ...def, relaciones: def.relaciones.map((r, j) => j === i ? { ...r, ...p } : r) });

  function anadir(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (def.relaciones.some(r => clave(r) === clave(nueva))) { setError("Esa relación ya existe."); return; }
    cambiar({ ...def, relaciones: [...def.relaciones, nueva] });
    setNueva({ ...nueva, desdeColumna: "", haciaColumna: "" });
  }

  async function sugerir() {
    setError("");
    try { setSugeridas(await api.relacionesSugeridas(id)); } catch (x) { setError(msj(x)); setSugeridas(null); }
  }

  const tablas = def.tablas.map(t => t.nombre);

  return (
    <div>
      {error && <div className="aviso error" role="alert">{error}</div>}
      <div className="tarjeta">
        <h2>Relaciones ({def.relaciones.length})</h2>
        <p className="suave">
          Cada relación une una columna del lado «muchos» (por ejemplo, Ventas[AgenteId]) con la columna del lado «uno» (Agentes[AgenteId]), que no puede tener valores repetidos.
          El filtro va del lado «uno» al «muchos». Las relaciones muchos-a-muchos no se admiten: use una tabla puente.
        </p>
        {def.relaciones.length === 0 ? <p className="suave">No hay relaciones.</p> : (
          <table className="datos">
            <thead><tr><th>Desde (muchos)</th><th>Hacia (uno)</th><th>Tipo</th><th>Dirección</th><th>Activa</th><th>Estado</th><th></th></tr></thead>
            <tbody>{def.relaciones.map((r, i) => {
              const e = estados.get(clave(r));
              return (
                <tr key={i}>
                  <td>{r.desdeTabla}[{r.desdeColumna}]</td><td>{r.haciaTabla}[{r.haciaColumna}]</td>
                  <td><select value={r.cardinalidad} disabled={!puedeEditar} onChange={ev => cambiarRel(i, { cardinalidad: ev.target.value })}>
                    <option value="muchos-uno">muchos a uno</option><option value="uno-uno">uno a uno</option></select></td>
                  <td><select value={r.direccion} disabled={!puedeEditar} onChange={ev => cambiarRel(i, { direccion: ev.target.value })}>
                    <option value="simple">simple</option><option value="doble">doble</option></select></td>
                  <td><input type="checkbox" aria-label="Activa" checked={r.activa} disabled={!puedeEditar} onChange={ev => cambiarRel(i, { activa: ev.target.checked })} /></td>
                  <td>{!e ? <span className="suave">sin comprobar</span> : e.valida
                    ? <span className="estado ok">válida</span> : <span className="estado error" title={e.mensaje}>inválida</span>}
                    {e && e.valida && e.huerfanas > 0 ? <div className="suave">{e.huerfanas.toLocaleString("es-ES")} filas sin correspondencia</div> : null}
                    {e && !e.valida ? <div className="suave">{e.mensaje}</div> : null}</td>
                  <td>{puedeEditar && <button className="btn" onClick={() => cambiar({ ...def, relaciones: def.relaciones.filter((_, j) => j !== i) })}>Quitar</button>}</td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
      </div>

      {puedeEditar && (
        <div className="seccion cols-2">
          <form className="tarjeta" onSubmit={anadir}>
            <h2>Nueva relación</h2>
            <datalist id="rel-desde">{columnas(nueva.desdeTabla).map(c => <option key={c} value={c} />)}</datalist>
            <datalist id="rel-hacia">{columnas(nueva.haciaTabla).map(c => <option key={c} value={c} />)}</datalist>
            <div className="campo"><label htmlFor="rel-dt">Tabla del lado «muchos»</label>
              <select id="rel-dt" value={nueva.desdeTabla} onChange={e => setNueva({ ...nueva, desdeTabla: e.target.value })} required>
                <option value="">— elige —</option>{tablas.map(t => <option key={t}>{t}</option>)}</select></div>
            <div className="campo"><label htmlFor="rel-dc">Columna</label>
              <input id="rel-dc" list="rel-desde" value={nueva.desdeColumna} onChange={e => setNueva({ ...nueva, desdeColumna: e.target.value })} required /></div>
            <div className="campo"><label htmlFor="rel-ht">Tabla del lado «uno»</label>
              <select id="rel-ht" value={nueva.haciaTabla} onChange={e => setNueva({ ...nueva, haciaTabla: e.target.value })} required>
                <option value="">— elige —</option>{tablas.map(t => <option key={t}>{t}</option>)}</select></div>
            <div className="campo"><label htmlFor="rel-hc">Columna</label>
              <input id="rel-hc" list="rel-hacia" value={nueva.haciaColumna} onChange={e => setNueva({ ...nueva, haciaColumna: e.target.value })} required /></div>
            <button className="btn principal">Añadir relación</button>
          </form>

          <div className="tarjeta">
            <h2>Sugerencias</h2>
            <p className="suave">Busca columnas con el mismo nombre y tipo compatible donde un lado tiene valores únicos. Necesita los datos cargados y guardados.</p>
            <button className="btn" onClick={sugerir}>Buscar relaciones</button>
            {sugeridas && (sugeridas.length === 0 ? <p className="suave">No se encontró ninguna relación nueva.</p> : (
              <ul className="lista-plana">{sugeridas.map(s => (
                <li key={clave(s)}>
                  {s.desdeTabla}[{s.desdeColumna}] → {s.haciaTabla}[{s.haciaColumna}] ({s.cardinalidad === "uno-uno" ? "uno a uno" : "muchos a uno"}
                  {s.huerfanas > 0 ? `, ${s.huerfanas.toLocaleString("es-ES")} sin correspondencia` : ""}){" "}
                  <button className="btn" onClick={() => {
                    cambiar({ ...def, relaciones: [...def.relaciones, { ...s, direccion: "simple", activa: true }] });
                    setSugeridas(sugeridas.filter(x => x !== s));
                  }}>Añadir</button>
                </li>
              ))}</ul>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
