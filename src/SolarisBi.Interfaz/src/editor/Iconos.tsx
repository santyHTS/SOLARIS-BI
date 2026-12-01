// Iconos propios en SVG (sin librerías ni CDN). El color sale siempre de las hojas de estilo.
import type { ReactNode } from "react";
import type { TipoVisual } from "../visuales/tipos";
import type { ClaveOrigen } from "./origenes";

function Svg({ children, tam = 22, clase = "" }: { children: ReactNode; tam?: number; clase?: string }) {
  return <svg className={`icono ${clase}`} width={tam} height={tam} viewBox="0 0 24 24" aria-hidden="true" focusable="false">{children}</svg>;
}

const VISUALES: Record<TipoVisual, ReactNode> = {
  tarjeta: <><rect className="t" x="3" y="5" width="18" height="14" rx="2" /><path className="t" d="M7 10h6" /><path className="a gr" d="M7 15h10" /></>,
  columnas: <><path className="t" d="M3 21h18" /><rect className="r" x="5" y="11" width="3.5" height="9" /><rect className="ra" x="10.2" y="5" width="3.5" height="15" /><rect className="r" x="15.4" y="14" width="3.5" height="6" /></>,
  barras: <><path className="t" d="M3 3v18" /><rect className="r" x="4" y="5" width="11" height="3.5" /><rect className="ra" x="4" y="10.2" width="17" height="3.5" /><rect className="r" x="4" y="15.4" width="7" height="3.5" /></>,
  lineas: <><path className="t" d="M3 3v18h18" /><path className="a" d="M5 16l5-6 4 3 6-8" /></>,
  areas: <><path className="t" d="M3 3v18h18" /><path className="ra" d="M5 20v-6l5-5 4 4 6-7v14z" /></>,
  combinado: <><path className="t" d="M3 21h18" /><rect className="r" x="5" y="13" width="3.5" height="7" /><rect className="r" x="10.2" y="10" width="3.5" height="10" /><rect className="r" x="15.4" y="15" width="3.5" height="5" /><path className="a" d="M4 9l6-5 5 4 5-4" /></>,
  circular: <><circle className="r" cx="12" cy="12" r="9" /><path className="ra" d="M12 12V3a9 9 0 0 1 8.5 12z" /></>,
  dispersion: <><path className="t" d="M3 3v18h18" /><circle className="r" cx="8" cy="15" r="1.8" /><circle className="ra" cx="12" cy="9" r="2.4" /><circle className="r" cx="17" cy="13" r="1.8" /><circle className="ra" cx="18" cy="6" r="1.5" /></>,
  medidor: <><path className="t gr" d="M4 17a8 8 0 0 1 16 0" /><path className="a gr" d="M4 17a8 8 0 0 1 11-7.4" /><path className="t" d="M12 17l3-5" /></>,
  anillos: <><circle className="t" cx="7" cy="12" r="4.5" /><path className="a gr" d="M7 7.5a4.5 4.5 0 0 1 4.5 4.5" /><circle className="t" cx="17" cy="12" r="4.5" /><path className="a gr" d="M17 7.5a4.5 4.5 0 1 1-4.5 4.5" /></>,
  treemap: <><rect className="ra" x="3" y="4" width="10" height="16" /><rect className="r" x="14" y="4" width="7" height="9" /><rect className="r" x="14" y="14" width="3.5" height="6" /><rect className="ra" x="18.5" y="14" width="2.5" height="6" /></>,
  embudo: <><rect className="ra" x="3" y="4" width="18" height="4" /><rect className="r" x="6" y="10" width="12" height="4" /><rect className="ra" x="9" y="16" width="6" height="4" /></>,
  cascada: <><path className="t" d="M3 21h18" /><rect className="ra" x="4" y="13" width="3.5" height="7" /><rect className="r" x="8.7" y="8" width="3.5" height="5" /><rect className="r" x="13.4" y="5" width="3.5" height="3" /><rect className="ra" x="18" y="5" width="3" height="15" /></>,
  tabla: <><rect className="ra" x="3" y="4" width="18" height="4" /><path className="t" d="M3 4h18v16H3zM3 12h18M3 16h18M9 8v12M15 8v12" /></>,
  matriz: <><rect className="ra" x="3" y="4" width="18" height="4" /><rect className="ra" x="3" y="8" width="5" height="12" /><path className="t" d="M3 4h18v16H3zM8 8h13M8 14h13M8 4v16M14.5 4v16" /></>,
  segmentacion: <><path className="t" d="M4 4h16l-6 8v7l-4-2v-5z" /><path className="a" d="M15 16h6M15 19h6" /></>,
  texto: <><path className="t gr" d="M5 6h14M12 6v13" /><path className="a" d="M4 21h16" /></>,
};

export const IconoVisual = ({ tipo, tam }: { tipo: TipoVisual; tam?: number }) => <Svg tam={tam}>{VISUALES[tipo]}</Svg>;

export const IconoBuscar = ({ tam = 18 }: { tam?: number }) => (
  <Svg tam={tam} clase="buscar"><circle className="t gr" cx="10.5" cy="10.5" r="6.5" /><path className="t" d="M15.5 15.5L21 21" /></Svg>
);

const ORIGEN: Record<ClaveOrigen, ReactNode> = {
  sqlserver: <><ellipse className="ra" cx="12" cy="5" rx="8" ry="2.8" /><path className="t" d="M4 5v14c0 1.5 3.6 2.8 8 2.8s8-1.3 8-2.8V5M4 12c0 1.5 3.6 2.8 8 2.8s8-1.3 8-2.8" /></>,
  bigquery: <><circle className="t gr" cx="11" cy="11" r="7.5" /><path className="a gr" d="M16.5 16.5L21 21M8 12v2M11 8v6M14 10v4" /></>,
  excel: <><path className="t" d="M6 3h9l4 4v14H6zM15 3v4h4" /><path className="a gr" d="M9 11l6 7M15 11l-6 7" /></>,
  csv: <><path className="t" d="M6 3h9l4 4v14H6zM15 3v4h4" /><path className="a" d="M9 12h7M9 15h7M9 18h4" /></>,
  mysql: <><ellipse className="t" cx="12" cy="5" rx="7" ry="2.5" /><path className="t" d="M5 5v14c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V5" /></>,
  postgresql: <><ellipse className="t" cx="12" cy="5" rx="7" ry="2.5" /><path className="t" d="M5 5v14c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V5M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" /></>,
  mongodb: <><path className="t gr" d="M9 4c-3 0-1 7-4 8 3 1 1 8 4 8M15 4c3 0 1 7 4 8-3 1-1 8-4 8" /></>,
  odbc: <><path className="t gr" d="M8 4v5M16 4v5M6 9h12v3a6 6 0 0 1-12 0zM12 18v3" /></>,
};

export const IconoOrigen = ({ origen, tam = 34 }: { origen: ClaveOrigen; tam?: number }) => <Svg tam={tam}>{ORIGEN[origen]}</Svg>;

/** Los iconos que puede llevar un módulo del portal (los mismos nombres que admite el servidor). */
const MODULO: Record<string, ReactNode> = {
  wifi: <><path className="t gr" d="M3 9a13 13 0 0 1 18 0M6.500 12.500a8 8 0 0 1 11 0M9.800 16a3.200 3.200 0 0 1 4.400 0" /><path className="t gr" d="M12 19.500v.100" /></>,
  personas: <><circle className="t" cx="9" cy="8" r="3.500" /><path className="t" d="M3 20v-1.500A4.500 4.500 0 0 1 7.500 14h3a4.500 4.500 0 0 1 4.500 4.500V20M16 5a3.500 3.500 0 0 1 0 6.500M18 14.300a4.500 4.500 0 0 1 3 4.200V20" /></>,
  portapapeles: <><path className="t" d="M9 5H6v16h12V5h-3M9 3h6v4H9zM9 12h6M9 16h6" /></>,
  libro: <path className="t" d="M12 6C10 4.500 7 4 3 4.500V19c4-.500 7 0 9 1.500 2-1.500 5-2 9-1.500V4.500C17 4 14 4.500 12 6zM12 6v14.500" />,
  grafico: <><path className="t" d="M4 4v16h16" /><path className="t gr" d="M8 16v-4M12 16V8M16 16v-6" /></>,
  telefono: <path className="t" d="M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z" />,
  ticket: <path className="t" d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM14 7v2M14 11v2M14 15v2" />,
  estrella: <path className="t" d="M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1.100 5.800L12 16.800l-5.300 2.800 1.100-5.800-4.300-4.100 5.900-.800z" />,
};
export const ICONOS_MODULO = Object.keys(MODULO);
export const IconoModulo = ({ nombre, tam = 20 }: { nombre: string; tam?: number }) => <Svg tam={tam}>{MODULO[nombre] ?? MODULO.grafico}</Svg>;

const UI = {
  datos: <><ellipse className="t" cx="11" cy="6" rx="7" ry="2.5" /><path className="t" d="M4 6v12c0 1.4 3.1 2.5 7 2.5M18 6v5M4 12c0 1.4 3.1 2.5 7 2.5" /><path className="a gr" d="M18 14v7M14.500 17.500h7" /></>,
  actualizar: <path className="t gr" d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5" />,
  guardar: <path className="t" d="M4 4h13l3 3v13H4zM8 4v5h8V4M8 20v-6h8v6" />,
  construir: <><rect className="r" x="4" y="11" width="4" height="9" /><rect className="ra" x="10" y="5" width="4" height="15" /><rect className="r" x="16" y="14" width="4" height="6" /></>,
  formato: <><path className="t" d="M13 4l7 7-6 3-4-4z" /><path className="a gr" d="M10 11l-6 9 9-6" /></>,
  mas: <path className="t gr" d="M12 5v14M5 12h14" />,
  campoTexto: <path className="t" d="M5 7V5h14v2M12 5v14M9 19h6" />,
  campoNumero: <path className="t" d="M9 4L7 20M17 4l-2 16M4 9h16M3 15h16" />,
  campoFecha: <path className="t" d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5" />,
  medida: <path className="a gr" d="M18 6V4H6l7 8-7 8h12v-2" />,
  organizar: <><rect className="t" x="3" y="4" width="8" height="7" /><rect className="t" x="13" y="4" width="8" height="7" /><rect className="ra" x="3" y="13" width="18" height="7" /></>,
  filtro: <path className="t" d="M4 5h16l-6 7.500V19l-4-2v-4.500z" />,
  // Modo del informe: editarlo o verlo como quedará publicado.
  lapiz: <><path className="t" d="M4 20l1-4L16 5l3 3L8 19z" /><path className="a gr" d="M14 7l3 3" /></>,
  ojo: <><path className="t" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle className="a" cx="12" cy="12" r="2.8" /></>,
  // Organizar en colocación libre: alinear, repartir, igualar, agrupar y delante/detrás.
  alIzquierda: <><path className="a gr" d="M4 3v18" /><rect className="r" x="6" y="6" width="12" height="4" /><rect className="r" x="6" y="14" width="7" height="4" /></>,
  alCentro: <><path className="a gr" d="M12 3v18" /><rect className="r" x="5" y="6" width="14" height="4" /><rect className="r" x="8" y="14" width="8" height="4" /></>,
  alDerecha: <><path className="a gr" d="M20 3v18" /><rect className="r" x="6" y="6" width="12" height="4" /><rect className="r" x="11" y="14" width="7" height="4" /></>,
  alArriba: <><path className="a gr" d="M3 4h18" /><rect className="r" x="6" y="6" width="4" height="12" /><rect className="r" x="14" y="6" width="4" height="7" /></>,
  alMedio: <><path className="a gr" d="M3 12h18" /><rect className="r" x="6" y="5" width="4" height="14" /><rect className="r" x="14" y="8" width="4" height="8" /></>,
  alAbajo: <><path className="a gr" d="M3 20h18" /><rect className="r" x="6" y="6" width="4" height="12" /><rect className="r" x="14" y="11" width="4" height="7" /></>,
  repartirH: <><path className="t" d="M3 4v16M21 4v16" /><rect className="r" x="6" y="8" width="3.5" height="8" /><rect className="ra" x="10.25" y="8" width="3.5" height="8" /><rect className="r" x="14.5" y="8" width="3.5" height="8" /></>,
  repartirV: <><path className="t" d="M4 3h16M4 21h16" /><rect className="r" x="8" y="6" width="8" height="3.5" /><rect className="ra" x="8" y="10.25" width="8" height="3.5" /><rect className="r" x="8" y="14.5" width="8" height="3.5" /></>,
  igualAncho: <><rect className="r" x="5" y="5" width="14" height="5" /><rect className="r" x="5" y="14" width="14" height="5" /><path className="a" d="M3 12h18M3 12l2-2M3 12l2 2M21 12l-2-2M21 12l-2 2" /></>,
  igualAlto: <><rect className="r" x="5" y="5" width="5" height="14" /><rect className="r" x="14" y="5" width="5" height="14" /><path className="a" d="M12 3v18M12 3l-2 2M12 3l2 2M12 21l-2-2M12 21l2-2" /></>,
  agrupar: <><rect className="t" x="3" y="3" width="18" height="18" rx="2" strokeDasharray="3 2" /><rect className="r" x="6" y="6" width="6" height="5" /><rect className="ra" x="11" y="12" width="7" height="6" /></>,
  desagrupar: <><rect className="r" x="3" y="4" width="8" height="7" /><rect className="ra" x="13" y="13" width="8" height="7" /><path className="t" d="M14 4h6v6M4 14v6h6" /></>,
  alFrente: <><rect className="t" x="3" y="3" width="11" height="11" /><rect className="ra" x="9" y="9" width="12" height="12" /></>,
  alFondo: <><rect className="ra" x="3" y="3" width="11" height="11" /><rect className="tapa" x="9" y="9" width="12" height="12" /></>,
  papelera: <path className="t" d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />,
  // Carril de la aplicación: informes, orígenes y conexiones, modelos y espacios.
  informes: <><rect className="t" x="3.5" y="3.5" width="17" height="17" rx="2.5" /><rect className="ra" x="6.5" y="6.5" width="5" height="4" rx="1" /><path className="t" d="M14 7.5h3.5M6.5 14h11M6.5 17h7" /></>,
  enchufe: <><path className="t" d="M9 3v4M15 3v4M7 7h10v4a5 5 0 0 1-10 0z" /><path className="a gr" d="M12 16v5" /></>,
  espacios: <><rect className="t" x="3" y="4" width="8" height="7" rx="1.5" /><rect className="t" x="13" y="4" width="8" height="7" rx="1.5" /><rect className="ra" x="3" y="13" width="8" height="7" rx="1.5" /><rect className="t" x="13" y="13" width="8" height="7" rx="1.5" /></>,
  // Barra lateral del modelo: informe, tablas, relaciones y medidas.
  // Con los mismos tonos que la calculadora de medidas (azul, verde azulado y el naranja de SOLARIS).
  vistaInforme: <>
    <rect className="casilla-a" x="6.5" y="11" width="3.4" height="7.5" rx=".8" /><rect className="casilla-c" x="11.3" y="6" width="3.4" height="12.5" rx=".8" />
    <rect className="casilla-b" x="16.1" y="13" width="3.4" height="5.5" rx=".8" /><path className="t" d="M4 3.5V20h16.5" />
  </>,
  vistaTablas: <>
    <rect className="casilla-a" x="3.5" y="4" width="17" height="5" rx="1" /><rect className="casilla-b suave" x="3.5" y="9" width="6" height="11" />
    <rect className="t" x="3.5" y="4" width="17" height="16" rx="1" /><path className="t" d="M3.5 9h17M3.5 14.5h17M9.5 9v11M15 9v11" />
  </>,
  vistaModelo: <>
    <path className="t" d="M10 6h2v12h-2M12 12h2" />
    <rect className="casilla-a" x="3" y="3" width="7" height="6" rx="1.2" /><rect className="casilla-c" x="14" y="9" width="7" height="6" rx="1.2" />
    <rect className="casilla-b" x="3" y="15" width="7" height="6" rx="1.2" />
  </>,
  // Calculadora: un círculo con + − × ÷ en cuatro casillas.
  vistaMedidas: <>
    <circle className="t" cx="12" cy="12" r="10.3" />
    <rect className="casilla-a" x="6.2" y="6.2" width="5.2" height="5.2" rx="1.2" /><rect className="casilla-b" x="12.6" y="6.2" width="5.2" height="5.2" rx="1.2" />
    <rect className="casilla-b" x="6.2" y="12.6" width="5.2" height="5.2" rx="1.2" /><rect className="casilla-a" x="12.6" y="12.6" width="5.2" height="5.2" rx="1.2" />
    <path className="signo" d="M8.8 7.6v2.4M7.6 8.8h2.4M14 8.8h2.4M7.95 14.25l1.7 1.7M9.65 14.25l-1.7 1.7M14.1 15.2h2.2" />
    <circle className="punto" cx="15.2" cy="13.75" r=".62" /><circle className="punto" cx="15.2" cy="16.65" r=".62" />
  </>,
};

export type NombreIcono = keyof typeof UI;
export const Icono = ({ n, tam = 16 }: { n: NombreIcono; tam?: number }) => <Svg tam={tam}>{UI[n]}</Svg>;
