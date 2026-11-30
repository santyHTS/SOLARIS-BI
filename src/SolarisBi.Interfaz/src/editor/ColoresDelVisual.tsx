import type { ConsultaModelo } from "../api";
import { claseDe, CON_COLORES, NUMERO_COLORES, nombresDeColor } from "../visuales/colores";
import { useConsulta } from "../visuales/comun";
import type { Visual } from "../visuales/tipos";

type Props = { modeloId: number; version: string; visual: Visual; consulta: ConsultaModelo | null; cambiar: (v: Visual) => void };

const TONOS = Array.from({ length: NUMERO_COLORES }, (_, i) => i);

/** Color de cada serie o categoría, siempre de la paleta. */
export function ColoresDelVisual({ modeloId, version, visual, consulta, cambiar }: Props) {
  const datos = useConsulta(modeloId, CON_COLORES.includes(visual.tipo) ? consulta : null, version);
  const nombres = nombresDeColor(visual, datos.res);
  const colores = visual.opciones.colores;
  const poner = (c: Record<string, number>) => cambiar({ ...visual, opciones: { ...visual.opciones, colores: c } });

  if (!CON_COLORES.includes(visual.tipo)) return <p className="suave panel-nota">Este tipo de visual no admite colores por serie.</p>;
  if (!nombres.length) return <p className="suave panel-nota">{datos.error || "Los colores aparecen cuando el gráfico tiene datos y series."}</p>;

  return (
    <div className="colores-visual">
      {nombres.map((n, i) => {
        const actual = claseDe(colores, n, i);
        return (
          <div key={n} className="color-serie" role="group" aria-label={`Color de ${n}`}>
            <span title={n}>{n}</span>
            <div className="muestras">
              {TONOS.map(t => (
                <button key={t} type="button" className={`muestra s${t}`} aria-label={`Color ${t + 1} para ${n}`} aria-pressed={actual === `s${t}`}
                  onClick={() => poner({ ...colores, [n]: t })} />
              ))}
            </div>
          </div>
        );
      })}
      <button type="button" className="btn compacto" disabled={!Object.keys(colores).length} onClick={() => poner({})}>Restablecer colores</button>
    </div>
  );
}
