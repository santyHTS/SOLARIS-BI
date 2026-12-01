import { ETIQUETA_NIVEL, ICONO_NIVEL, type Nivel } from "./modelo";

/** Estado con color, icono y texto: el color nunca va solo. */
export function Indicador({ nivel, texto, titulo, compacto }: { nivel: Nivel; texto?: string; titulo?: string; compacto?: boolean }) {
  const t = texto ?? ETIQUETA_NIVEL[nivel];
  return (
    <span className={`pastilla-estado nivel-${nivel} ${compacto ? "compacto" : ""}`} title={titulo ?? t} role="img" aria-label={`${ETIQUETA_NIVEL[nivel]}: ${t}`}>
      <i aria-hidden="true">{ICONO_NIVEL[nivel]}</i>{!compacto && <span>{t}</span>}
    </span>
  );
}

/** Un mensaje de diagnóstico con su nivel. */
export function Mensaje({ nivel, children }: { nivel: Nivel; children: React.ReactNode }) {
  return <div className={`mensaje-diagnostico nivel-${nivel}`} role={nivel === "error" ? "alert" : undefined}><Indicador nivel={nivel} compacto /><div>{children}</div></div>;
}
