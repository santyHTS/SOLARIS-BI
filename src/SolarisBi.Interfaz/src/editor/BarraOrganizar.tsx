import type { Alineacion, Eje } from "./alinear";
import type { Colocacion } from "./hoja";
import { Icono, type NombreIcono } from "./Iconos";

type Props = {
  /** Cuántos visuales del lienzo hay seleccionados. */
  cuantos: number;
  libre: boolean;
  cambiarColocacion: (c: Colocacion) => void;
  alinear: (modo: Alineacion) => void;
  distribuir: (eje: Eje) => void;
  igualar: (que: "ancho" | "alto") => void;
  /** Lo seleccionado ya es un grupo (entonces se ofrece desagrupar). */
  agrupado: boolean;
  agrupar: () => void; desagrupar: () => void;
  alFrente: () => void; alFondo: () => void;
  quitar: () => void;
};

const ALINEAR: [Alineacion, string, NombreIcono][] = [
  ["izquierda", "Alinear a la izquierda", "alIzquierda"], ["centro", "Centrar en horizontal", "alCentro"], ["derecha", "Alinear a la derecha", "alDerecha"],
  ["arriba", "Alinear arriba", "alArriba"], ["medio", "Centrar en vertical", "alMedio"], ["abajo", "Alinear abajo", "alAbajo"],
];

/**
 * Colocación de la página y, con algo seleccionado, las herramientas de Looker: alinear, repartir, igualar tamaños, agrupar,
 * delante/detrás y quitar. Usarlas pasa la página a colocación libre (si no, la colocación automática las desharía).
 */
export function BarraOrganizar(p: Props) {
  const boton = (icono: NombreIcono, titulo: string, hacer: () => void, activo = true) => (
    <button key={titulo} type="button" title={titulo} aria-label={titulo} disabled={!activo} onClick={hacer}><Icono n={icono} tam={18} /></button>
  );
  return (
    <div className="barra-organizar" role="group" aria-label="Colocación y organización">
      <div className="segmentado colocacion" role="radiogroup" aria-label="Colocación de los gráficos">
        <button type="button" role="radio" aria-checked={!p.libre} onClick={() => p.cambiarColocacion("auto")}
          title="Los gráficos se acomodan solos: al mover uno, los demás se apartan y suben">Automática</button>
        <button type="button" role="radio" aria-checked={p.libre} onClick={() => p.cambiarColocacion("libre")}
          title="Cada gráfico se queda donde lo sueltes, como en Looker Studio">Libre</button>
      </div>
      {p.cuantos > 0 && (
        <>
          <span className="barra-rotulo">{p.cuantos === 1 ? "1 seleccionado" : `${p.cuantos} seleccionados`}</span>
          <div className="barra-iconos">{ALINEAR.map(([m, t, i]) => boton(i, t, () => p.alinear(m), p.cuantos > 1))}</div>
          <div className="barra-iconos">
            {boton("repartirH", "Repartir en horizontal (3 o más)", () => p.distribuir("horizontal"), p.cuantos > 2)}
            {boton("repartirV", "Repartir en vertical (3 o más)", () => p.distribuir("vertical"), p.cuantos > 2)}
            {boton("igualAncho", "Mismo ancho que el primero", () => p.igualar("ancho"), p.cuantos > 1)}
            {boton("igualAlto", "Mismo alto que el primero", () => p.igualar("alto"), p.cuantos > 1)}
          </div>
          <div className="barra-iconos">
            {p.agrupado ? boton("desagrupar", "Desagrupar", p.desagrupar) : boton("agrupar", "Agrupar (se mueven juntos)", p.agrupar, p.cuantos > 1)}
            {boton("alFrente", "Traer al frente", p.alFrente)}
            {boton("alFondo", "Enviar al fondo", p.alFondo)}
            {boton("papelera", "Quitar lo seleccionado (Supr)", p.quitar)}
          </div>
        </>
      )}
    </div>
  );
}
