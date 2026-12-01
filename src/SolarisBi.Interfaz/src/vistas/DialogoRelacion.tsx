import { useState } from "react";
import { Dialogo } from "../portal/Dialogo";
import { parColumnas } from "../relaciones/modelo";
import type { Entorno } from "../relaciones/tipos";
import { FichaCardinalidad } from "./FichaCardinalidad";

type Lado = { tabla: string; columna: string };
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Una tabla (lista desplegable) y sus campos, con búsqueda escrita: Intro elige el primero que coincide. */
function SelectorCampo({ titulo, valor, cambiar, entorno, otra }: { titulo: string; valor: Lado; cambiar: (l: Lado) => void; entorno: Entorno; otra: string }) {
  const [busqueda, setBusqueda] = useState("");
  const columnas = entorno.columnasDe(valor.tabla);
  const filtradas = columnas.filter(c => sinTildes(c.nombre).includes(sinTildes(busqueda.trim())));
  const id = `campo-${titulo.replace(/\W/g, "")}`;
  return (
    <fieldset className="selector-campo">
      <legend>{titulo}</legend>
      <label className="campo">Tabla
        <select value={valor.tabla} onChange={e => { cambiar({ tabla: e.target.value, columna: "" }); setBusqueda(""); }}>
          <option value="">— elige —</option>
          {entorno.def.tablas.map(t => <option key={t.nombre} value={t.nombre} disabled={t.nombre === otra}>{t.nombre}</option>)}
        </select>
      </label>
      <label className="campo">Buscar campo
        <input type="search" value={busqueda} placeholder="Escribe para buscar…" disabled={!valor.tabla} aria-controls={id}
          onChange={e => setBusqueda(e.target.value)}
          onKeyDown={e => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (filtradas[0]) cambiar({ ...valor, columna: filtradas[0].nombre });
            else if (columnas.length === 0 && busqueda.trim()) cambiar({ ...valor, columna: busqueda.trim() });
          }} />
      </label>
      <ul className="lista-campos" id={id} role="listbox" aria-label={`Campos de ${valor.tabla || "la tabla"}`}>
        {filtradas.map(c => (
          <li key={c.nombre} role="option" aria-selected={c.nombre === valor.columna}>
            <button type="button" onClick={() => cambiar({ ...valor, columna: c.nombre })}>
              <span className="nombre">{c.nombre}</span><span className="suave">{c.tipo.toLowerCase()}</span>
            </button>
          </li>
        ))}
        {valor.tabla && columnas.length === 0 && (
          <li className="suave">Sin datos cargados: escribe el nombre exacto de la columna y pulsa Intro.</li>
        )}
        {columnas.length > 0 && filtradas.length === 0 && <li className="suave">Ningún campo coincide con «{busqueda}».</li>}
      </ul>
      <p className="campo-elegido">{valor.columna ? <>Elegido: <b>{valor.tabla}[{valor.columna}]</b></> : <span className="suave">Elige un campo.</span>}</p>
    </fieldset>
  );
}

type Props = { entorno: Entorno; inicial?: Lado; cerrar: () => void };

/** «+ Relación»: las dos tablas con sus campos lado a lado; al elegir uno de cada se detecta la cardinalidad y se crea al confirmar. */
export function DialogoRelacion({ entorno, inicial, cerrar }: Props) {
  const tablas = entorno.def.tablas.map(t => t.nombre);
  const [a, setA] = useState<Lado>(inicial ?? { tabla: tablas[0] ?? "", columna: "" });
  const [b, setB] = useState<Lado>({ tabla: tablas.find(t => t !== a.tabla) ?? "", columna: "" });
  const par = a.tabla && b.tabla && a.columna && b.columna && a.tabla !== b.tabla
    ? { desdeTabla: a.tabla, desdeColumna: a.columna, haciaTabla: b.tabla, haciaColumna: b.columna } : null;
  const existe = par && entorno.def.relaciones.some(r => parColumnas(r) === parColumnas({ ...par, cardinalidad: "", direccion: "", activa: true }));
  // Al crear, la ficha elige la relación nueva: entonces se cierra la ventana.
  const enVentana: Entorno = { ...entorno, seleccionar: s => { entorno.seleccionar(s); cerrar(); } };

  return (
    <Dialogo titulo="Nueva relación" cerrar={cerrar} ancho>
      <p className="suave">Elige un campo de cada tabla. La cardinalidad se detecta con los datos cargados y se puede cambiar antes de crearla.</p>
      <div className="dos-tablas">
        <SelectorCampo titulo="Primera tabla" valor={a} cambiar={setA} entorno={entorno} otra={b.tabla} />
        <span className="union-tablas" aria-hidden="true">⟷</span>
        <SelectorCampo titulo="Segunda tabla" valor={b} cambiar={setB} entorno={entorno} otra={a.tabla} />
      </div>
      {existe && <p className="ficha-aviso">Esos dos campos ya están relacionados.</p>}
      {par && !existe
        ? <FichaCardinalidad key={JSON.stringify(par)} entorno={enVentana} propuesta={par} alCerrar={cerrar} />
        : !existe && <p className="suave">Cuando elijas los dos campos verás aquí la cardinalidad y si es correcta.</p>}
    </Dialogo>
  );
}
