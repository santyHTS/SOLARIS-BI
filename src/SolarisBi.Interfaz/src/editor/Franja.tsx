import { Icono } from "./Iconos";

type Props = {
  titulo: string;
  /** En qué lado está el panel: decide hacia dónde apunta la flecha de abrir. */
  lado: "izquierda" | "derecha";
  filtro?: boolean;
  aviso?: boolean;
  abrir: () => void;
};

/** Un panel plegado: una franja con la flecha, el nombre en vertical y, en Filtros, el embudo. */
export function Franja({ titulo, lado, filtro, aviso, abrir }: Props) {
  return (
    <button type="button" className={`franja franja-${lado}`} aria-expanded={false} onClick={abrir}
      aria-label={`Abrir el panel «${titulo}»${aviso ? " (hay algo filtrado)" : ""}`}>
      <span className="franja-flecha" aria-hidden="true">{lado === "derecha" ? "«" : "»"}</span>
      <span className="franja-texto">
        {filtro && <Icono n="filtro" />}
        {titulo}
        {aviso && <i className="franja-aviso" aria-hidden="true" />}
      </span>
    </button>
  );
}
