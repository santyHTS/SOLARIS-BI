import { useState } from "react";
import type { Catalogo, DefinicionModelo, EstadoActualizacion, RenombreModelo, TablaModelo } from "../api";
import { EditorTablas } from "../EditorTablas";
import { Icono } from "../editor/Iconos";
import { useMuestra } from "../relaciones/datos";
import { Mensaje } from "../relaciones/Indicador";
import { errorNombreColumna } from "../relaciones/renombrar";
import { TablaDatos } from "../relaciones/TablaDatos";

type Props = {
  id: number; def: DefinicionModelo; cambiar: (d: DefinicionModelo) => void; catalogo: Catalogo | null; estado: EstadoActualizacion | null;
  puedeEditar: boolean; renombres: RenombreModelo[]; renombrar: (r: RenombreModelo) => string | null;
};

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const FILAS = 200;

function origen(t: TablaModelo): string {
  if (t.origen) return `${t.origen.esquema ? t.origen.esquema + "." : ""}${t.origen.nombre}`;
  if (t.calendario) return `calendario de ${t.calendario.tabla}`;
  if (t.unificacion) return `unión de ${t.unificacion.principal} y ${t.unificacion.secundaria}`;
  return "";
}

/** Vista de tablas: la lista a la izquierda y, al pulsar una, sus filas. */
export function VistaTablas({ id, def, cambiar, catalogo, estado, puedeEditar, renombres, renombrar }: Props) {
  const [sel, setSel] = useState(def.tablas[0]?.nombre ?? "");
  const [transformar, setTransformar] = useState(false);
  const tabla = def.tablas.find(t => igual(t.nombre, sel)) ?? def.tablas[0];
  const cat = tabla ? catalogo?.tablas.find(x => igual(x.nombre, tabla.nombre)) : undefined;
  const version = estado?.cargado ? String(estado.cargadoEn ?? "") : "";
  const muestra = useMuestra(id, cat?.cargada ? tabla.nombre : null, version, renombres, FILAS);

  if (transformar && tabla)
    return (
      <div>
        <button type="button" className="btn" onClick={() => setTransformar(false)}>← Volver a la vista de tablas</button>
        <EditorTablas id={id} def={def} cambiar={cambiar} catalogo={catalogo} puedeEditar={puedeEditar} inicial={tabla.nombre} />
      </div>
    );

  return (
    <div className="vista-lista">
      <aside className="lista-lateral" aria-label="Tablas del modelo">
        <h2>Tablas <span className="suave">{def.tablas.length}</span></h2>
        {def.tablas.length === 0 && <p className="suave">El modelo no tiene tablas: añádelas con «Obtener datos».</p>}
        <ul>
          {def.tablas.map(t => {
            const c = catalogo?.tablas.find(x => igual(x.nombre, t.nombre));
            return (
              <li key={t.nombre}>
                <button type="button" className="elemento-lista" aria-current={tabla === t ? "true" : undefined} onClick={() => setSel(t.nombre)}>
                  <Icono n="vistaTablas" tam={16} /><span className="nombre">{t.nombre}</span>
                  <span className="suave">{c?.cargada ? c.filas.toLocaleString("es-ES") : "—"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <section className="contenido-vista" aria-label={tabla ? `Vista previa de ${tabla.nombre}` : "Vista previa"}>
        {tabla && (
          <>
            <header className="cabecera-vista">
              <h2>{tabla.nombre}</h2>
              <span className="suave">{cat?.cargada ? `${cat.filas.toLocaleString("es-ES")} filas · ${cat.columnas.length} columnas` : "sin datos cargados"}{origen(tabla) ? ` · ${origen(tabla)}` : ""}</span>
              {puedeEditar && <button type="button" className="enlace derecha" onClick={() => setTransformar(true)}>Transformar…</button>}
            </header>
            {!cat?.cargada && <Mensaje nivel="neutro">Esta tabla no tiene datos cargados. Pulsa «Actualizar datos».</Mensaje>}
            {muestra.error && <Mensaje nivel="error">{muestra.error}</Mensaje>}
            {muestra.cargando && !muestra.datos && <p className="suave" role="status">Cargando filas…</p>}
            {muestra.datos && (
              <>
                <TablaDatos tamano="grande" etiqueta={`Filas de ${tabla.nombre}`} columnas={muestra.datos.columnas} filas={muestra.datos.filas}
                  procedencia={muestra.datos.procedencia}
                  alRenombrar={puedeEditar ? (c, n) => errorNombreColumna(muestra.datos!.columnas.map(x => x.nombre), n, c) ?? renombrar({ tipo: "columna", tabla: tabla.nombre, de: c, a: n }) : undefined} />
                <p className="suave pie-vista">
                  {muestra.datos.total > muestra.datos.filas.length ? `Primeras ${muestra.datos.filas.length.toLocaleString("es-ES")} de ${muestra.datos.total.toLocaleString("es-ES")} filas.` : `${muestra.datos.total.toLocaleString("es-ES")} filas.`}
                  {puedeEditar ? " Doble clic en el nombre de una columna para renombrarla." : ""}
                </p>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
