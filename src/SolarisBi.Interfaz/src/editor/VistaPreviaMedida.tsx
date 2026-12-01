import { useEffect, useState } from "react";
import { api, type AnalisisDeMedida, type DefinicionModelo, type FiltroConsulta, type Medida } from "../api";
import { useConsulta } from "../visuales/comun";
import { formatear } from "../visuales/formato";

type Props = { modeloId: number; version: string; def: DefinicionModelo; medida: Medida; filtros: FiltroConsulta[] };

/** Cómo está construida una medida: operación, partes con su valor, estructura y resultado con los filtros del gráfico. */
export function VistaPreviaMedida({ modeloId, version, def, medida, filtros }: Props) {
  const [analisis, setAnalisis] = useState<AnalisisDeMedida | null>(null);
  const [error, setError] = useState("");
  const clave = `${medida.nombre}\u0000${medida.expresion}\u0000${version}`;

  useEffect(() => {
    let vigente = true;
    setError("");
    api.analizarMedida(modeloId, medida.expresion, medida.nombre, def)
      .then(a => { if (vigente) setAnalisis(a); })
      .catch(e => { if (vigente) { setAnalisis(null); setError(e instanceof Error ? e.message : "No se pudo analizar la medida."); } });
    return () => { vigente = false; };
  }, [modeloId, clave]); // eslint-disable-line react-hooks/exhaustive-deps

  // El resultado y cada parte calculable se piden al motor en una sola consulta, con los mismos filtros que el gráfico.
  const calculables = (analisis?.partes ?? []).map((p, i) => ({ ...p, i })).filter(p => p.calculable);
  const valores = useConsulta(modeloId, analisis ? {
    dimensiones: [], filtros, orden: [], calculosRapidos: [], limite: 1, totalGeneral: false,
    medidas: [{ medida: medida.nombre, alias: "__resultado" }, ...calculables.map(p => ({ expresion: p.texto, alias: `__parte${p.i}` }))],
  } : null, version);

  const valorDe = (alias: string) => {
    const k = valores.res?.columnas.findIndex(c => c.nombre === alias) ?? -1;
    return k < 0 ? undefined : valores.res!.filas[0]?.[k] ?? null;
  };
  const formatoDeParte = (texto: string) => def.medidas.find(m => `[${m.nombre}]` === texto)?.formato;
  const cifra = (x: unknown, formato?: string) => (x === undefined ? "…" : x === null ? "n/d" : formatear(x, formato));

  if (error) return <p className="aviso error" role="alert">{error}</p>;
  if (!analisis) return <p className="suave panel-nota">Analizando la medida…</p>;

  const division = analisis.partes[0]?.rotulo === "Numerador";

  // De arriba abajo: el resultado, qué operación es, sus partes con su valor y, plegado, el detalle técnico.
  return (
    <div className="previa-medida">
      <p className="resultado-medida">
        <span>Resultado</span>
        <strong>{valores.error ? "—" : cifra(valorDe("__resultado"), medida.formato)}</strong>
      </p>
      {valores.error && <p className="previa-nota" role="alert">{valores.error}</p>}
      <p className="previa-operacion">Operación: <b>{analisis.operacion}</b></p>
      {analisis.partes.length > 0 && (
        <table className={`tabla-partes ${division ? "fraccion" : ""}`}>
          <tbody>
            {analisis.partes.map((p, i) => (
              <tr key={i} title={p.definicion ? `${p.texto} = ${p.definicion}` : undefined}>
                <td>{p.rotulo}</td>
                <td><code>{p.texto}</code></td>
                <td>{p.calculable ? cifra(valorDe(`__parte${i}`), formatoDeParte(p.texto)) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <details className="previa-detalle">
        <summary>Fórmula y campos</summary>
        <dl>
          <dt>Fórmula</dt><dd><code>{medida.expresion}</code></dd>
          <dt>Estructura</dt><dd><code>{analisis.estructura}</code></dd>
          <dt>Campos</dt><dd>{analisis.columnas.length ? analisis.columnas.join(", ") : "ninguno"}</dd>
        </dl>
      </details>
      <p className="previa-nota">{filtros.length ? "Calculado con los filtros que tiene ahora el gráfico." : "Calculado sin filtros."}</p>
    </div>
  );
}
