import type { ReactNode } from "react";
import { NOMBRES, type TipoVisual } from "../visuales/tipos";
import { Icono, IconoVisual } from "./Iconos";

type Props = {
  anadir: (t: TipoVisual) => void; nuevaMedida: () => void; organizar: () => void; hayVisuales: boolean;
  /** Herramientas de colocación (alinear, agrupar, delante/detrás), entre los gráficos y las acciones. */
  children?: ReactNode;
};

/** Herramientas del lienzo: añadir gráficos, colocarlos, crear medidas y ordenar la página. */
export function BarraHerramientas({ anadir, nuevaMedida, organizar, hayVisuales, children }: Props) {
  return (
    <div className="barra-herramientas" role="toolbar" aria-label="Herramientas del lienzo">
      <span className="barra-rotulo">Añadir</span>
      <div className="barra-iconos">
        {(Object.keys(NOMBRES) as TipoVisual[]).filter(t => t !== "segmentacion").map(t => (
          <button key={t} type="button" title={`Añadir: ${NOMBRES[t]}`} aria-label={`Añadir ${NOMBRES[t]}`} onClick={() => anadir(t)}>
            <IconoVisual tipo={t} />
          </button>
        ))}
      </div>
      {children}
      <div className="barra-acciones">
        <button type="button" className="btn boton-icono" onClick={nuevaMedida}><Icono n="medida" /> Nueva medida</button>
        <button type="button" className="btn boton-icono" onClick={organizar} disabled={!hayVisuales} title="Coloca todos los gráficos seguidos, sin huecos ni solapes y sin cambiar su tamaño">
          <Icono n="organizar" /> Organizar
        </button>
      </div>
    </div>
  );
}
