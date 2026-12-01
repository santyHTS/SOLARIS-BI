import { useState } from "react";
import type { Catalogo, DefinicionModelo } from "../api";
import type { Visual } from "../visuales/tipos";
import { Icono } from "./Iconos";
import { empezarArrastre, esFecha, esNumero, usa, type Elemento } from "./pozos";

type Props = {
  def: DefinicionModelo; catalogo: Catalogo | null; elementos: Elemento[]; seleccionado: Visual | null;
  alElegir: (e: Elemento) => void;
  alObtenerDatos?: () => void;
  alNuevaMedida?: () => void;
  plegar: () => void;
};

const iconoDe = (e: Elemento) => (e.clase === "medida" ? "medida" : esFecha(e.tipo) ? "campoFecha" : esNumero(e.tipo) ? "campoNumero" : "campoTexto");

/** Panel de la derecha: las tablas del modelo con sus campos, y las medidas. Se arrastran a los pozos o se pulsan. */
export function PanelDatos({ def, catalogo, elementos, seleccionado, alElegir, alObtenerDatos, alNuevaMedida, plegar }: Props) {
  const [buscar, setBuscar] = useState("");
  const [cerradas, setCerradas] = useState<Set<string>>(new Set());
  const q = buscar.trim().toLowerCase();
  const alternar = (n: string) => setCerradas(c => { const x = new Set(c); if (x.has(n)) x.delete(n); else x.add(n); return x; });

  const grupos = [
    ...def.tablas.map(t => {
      const info = catalogo?.tablas.find(x => x.nombre === t.nombre);
      const campos = elementos.filter(e => e.clase === "campo" && e.nombre.startsWith(`${t.nombre}[`));
      return { nombre: t.nombre, nota: info?.cargada ? `${info.filas.toLocaleString("es-ES")} filas` : "sin cargar", campos };
    }),
    { nombre: "Medidas", nota: "", campos: elementos.filter(e => e.clase === "medida") },
  ];
  const corto = (e: Elemento) => (e.clase === "medida" ? e.nombre : e.nombre.slice(e.nombre.indexOf("[") + 1, -1));

  return (
    <aside className="panel-lateral panel-datos" aria-label="Datos">
      <header className="panel-cab">
        <h2>Datos</h2>
        <button type="button" className="btn compacto" aria-label="Plegar el panel de datos" title="Plegar" onClick={plegar}>»</button>
      </header>
      <div className="panel-cuerpo">
        {alObtenerDatos && <button type="button" className="btn principal boton-icono" onClick={alObtenerDatos}><Icono n="datos" /> Obtener datos</button>}
        <input className="panel-buscar" aria-label="Buscar campos y medidas" placeholder="Buscar" value={buscar} onChange={e => setBuscar(e.target.value)} />
        {def.tablas.length === 0 && <p className="suave panel-nota">Todavía no hay tablas.</p>}
        {grupos.map((g, i) => {
          const visibles = q ? g.campos.filter(e => corto(e).toLowerCase().includes(q)) : g.campos;
          if (q && !visibles.length) return null;
          const abierta = !!q || !cerradas.has(g.nombre);
          const esMedidas = i === grupos.length - 1;
          return (
            <section key={esMedidas ? "\u0000medidas" : g.nombre} className="grupo-campos">
              <button type="button" className="grupo-titulo" aria-expanded={abierta} onClick={() => alternar(g.nombre)}>
                <span aria-hidden="true">{abierta ? "▾" : "▸"}</span> {g.nombre} {g.nota && <small className="suave">{g.nota}</small>}
              </button>
              {abierta && (
                <ul>
                  {visibles.map(e => (
                    <li key={e.nombre}>
                      <label draggable title={`${e.nombre} · arrástralo a un pozo o márcalo`}
                        onDragStart={x => empezarArrastre(x.dataTransfer, e)}>
                        <input type="checkbox" checked={!!seleccionado && usa(seleccionado, e)} onChange={() => alElegir(e)} />
                        <Icono n={iconoDe(e)} tam={14} />
                        <span>{corto(e)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
        {alNuevaMedida && <button type="button" className="btn" onClick={alNuevaMedida}>+ Nueva medida</button>}
      </div>
    </aside>
  );
}
