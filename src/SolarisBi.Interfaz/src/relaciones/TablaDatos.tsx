import { useState } from "react";
import { EdicionNombre } from "./EdicionNombre";

type Props = {
  columnas: { nombre: string; tipo: string }[];
  filas: unknown[][];
  /** Columnas resaltadas (las de la relación). */
  resaltadas?: string[];
  elegida?: string;
  claves?: Record<string, "PK" | "FK">;
  /** De qué tabla sale cada columna (tablas unificadas). */
  procedencia?: Record<string, string> | null;
  alElegir?: (columna: string) => void;
  /** Cambia el nombre de una columna; devuelve el motivo si no vale. */
  alRenombrar?: (columna: string, nuevo: string) => string | null;
  etiqueta: string;
  /** «grande» ocupa el alto de la vista en lugar de un recuadro bajo. */
  tamano?: "normal" | "grande";
};

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const fmt = (v: unknown) => (typeof v === "number" ? v.toLocaleString("es-ES") : typeof v === "boolean" ? (v ? "verdadero" : "falso") : String(v));

/** Filas de una tabla con su cabecera: tipo de dato, claves, columna resaltada y cambio de nombre con doble clic. */
export function TablaDatos({ columnas, filas, resaltadas = [], elegida, claves = {}, procedencia, alElegir, alRenombrar, etiqueta, tamano = "normal" }: Props) {
  const [editando, setEditando] = useState<string | null>(null);
  const marcada = (c: string) => resaltadas.some(r => igual(r, c));
  return (
    <div className={`tabla-datos ${tamano}`} role="region" aria-label={etiqueta} tabIndex={0}>
      <table className="datos">
        <thead>
          <tr>
            {columnas.map(c => (
              <th key={c.nombre} className={`${marcada(c.nombre) ? "resaltada" : ""} ${elegida && igual(elegida, c.nombre) ? "elegida" : ""}`}
                aria-sort="none" title={procedencia?.[c.nombre] ? `Sale de ${procedencia[c.nombre]}` : undefined}>
                {editando === c.nombre && alRenombrar ? (
                  <EdicionNombre valor={c.nombre} etiqueta={`Nuevo nombre de la columna ${c.nombre}`} cerrar={() => setEditando(null)}
                    aplicar={n => alRenombrar(c.nombre, n)} />
                ) : (
                  <button type="button" className="cab-columna" onClick={() => alElegir?.(c.nombre)}
                    onDoubleClick={() => { if (alRenombrar) setEditando(c.nombre); }}
                    onKeyDown={e => { if (e.key === "F2" && alRenombrar) { e.preventDefault(); setEditando(c.nombre); } }}
                    title={alRenombrar ? "Pulsa para analizarla · doble clic o F2 para renombrarla" : "Pulsa para analizarla"}>
                    {claves[c.nombre] && <abbr className={`clave ${claves[c.nombre]}`}>{claves[c.nombre]}</abbr>}
                    <span className="nombre">{c.nombre}</span>
                    <span className="tipo">{c.tipo.toLowerCase()}</span>
                  </button>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={i}>{f.map((v, j) => (
              <td key={j} className={`${marcada(columnas[j]?.nombre ?? "") ? "resaltada" : ""} ${typeof v === "number" ? "num" : ""}`}>
                {v === null || v === undefined ? <span className="suave" title="vacío">∅</span> : fmt(v)}
              </td>
            ))}</tr>
          ))}
          {filas.length === 0 && <tr><td colSpan={Math.max(1, columnas.length)} className="suave">Sin filas.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
