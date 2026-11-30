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

  return (
    <div className="previa-medida">
      <dl>
        <dt>Nombre</dt><dd>{medida.nombre}</dd>
        <dt>Operación</dt><dd>{analisis.operacion}</dd>
      </dl>
      {analisis.partes.length > 0 && (
        <ol className={`partes-medida ${division ? "fraccion" : ""}`}>
          {analisis.partes.map((p, i) => (
            <li key={i}>
              <span className="parte-rotulo">{p.rotulo}</span>
              <code>{p.texto}</code>
              {p.calculable && <strong>{cifra(valorDe(`__parte${i}`), formatoDeParte(p.texto))}</strong>}
              {p.definicion && <small className="suave">{p.texto} = <code>{p.definicion}</code></small>}
            </li>
          ))}
        </ol>
      )}
      <dl>
        <dt>Estructura</dt><dd><code>{analisis.estructura}</code></dd>
        <dt>Campos</dt><dd>{analisis.columnas.length ? analisis.columnas.join(", ") : "ninguno"}</dd>
        <dt>Fórmula completa</dt><dd><code>{medida.expresion}</code></dd>
      </dl>
      <p className="resultado-medida">
        <span>Resultado</span>
        <strong>{valores.error ? "—" : cifra(valorDe("__resultado"), medida.formato)}</strong>
      </p>
      {valores.error && <p className="suave panel-nota" role="alert">{valores.error}</p>}
      <p className="suave panel-nota">{filtros.length ? "Con los filtros que tiene ahora el gráfico." : "Sin filtros."}</p>
    </div>
  );
}
