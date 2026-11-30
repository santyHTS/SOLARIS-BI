import type { ReactNode } from "react";
import { useTamano } from "./comun";

/** Por debajo de esto no se dibuja: se mantiene el mínimo y el área se desplaza. */
const ALTO_MINIMO = 90;

type Props = { tituloX?: string; tituloY?: string; children: (ancho: number, alto: number) => ReactNode };

/**
 * El hueco de la gráfica dentro de su caja. Ocupa lo que dejan el título, la leyenda y los avisos, y le dice a la gráfica
 * cuánto mide. Su tamaño no depende de lo que se dibuja dentro, así que no hay bucle al medir.
 */
export function AreaGrafica({ tituloX, tituloY, children }: Props) {
  const { ref, ancho, alto } = useTamano();
  return (
    <div className="con-ejes">
      {tituloY ? <span className="titulo-eje titulo-eje-y">{tituloY}</span> : null}
      <div className="area-grafica" ref={ref}>
        {ancho >= 60 && <div className="area-grafica-dentro">{children(ancho, Math.max(ALTO_MINIMO, alto - 2))}</div>}
      </div>
      {tituloX ? <span className="titulo-eje titulo-eje-x">{tituloX}</span> : null}
    </div>
  );
}
