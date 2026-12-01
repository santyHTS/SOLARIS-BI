import type { Catalogo, DefinicionModelo, EstadoActualizacion, RenombreModelo } from "../api";
import type { Comprobaciones } from "./estados";
import type { Estado, Problema } from "./modelo";

/** Qué está elegido en el módulo: decide lo que enseña el panel inferior. */
export type Seleccion =
  | { tipo: "nada" }
  | { tipo: "tablas"; tablas: string[]; columna?: string }
  | { tipo: "relacion"; indice: number }
  | { tipo: "nueva"; desdeTabla: string; desdeColumna: string; haciaTabla: string; haciaColumna: string };

export const NADA: Seleccion = { tipo: "nada" };

/** Lo que comparten las piezas del módulo. Los nombres de catálogo y estado ya llevan aplicados los cambios sin guardar. */
export type Entorno = {
  id: number;
  def: DefinicionModelo;
  cambiar: (d: DefinicionModelo) => void;
  catalogo: Catalogo | null;
  estado: EstadoActualizacion | null;
  puedeEditar: boolean;
  /** Cambios de nombre sin guardar: los datos cargados todavía usan los nombres de antes. */
  renombres: RenombreModelo[];
  /** Cambia cuando hay datos nuevos en memoria: invalida análisis y muestras. */
  version: string;
  estadosTablas: Record<string, Estado>;
  estadosRel: Estado[];
  problemas: Problema[];
  comprobaciones: Comprobaciones;
  seleccionar: (s: Seleccion) => void;
  /** Devuelve el motivo si no se pudo (nombre no válido). */
  renombrarTabla: (de: string, a: string) => string | null;
  renombrarColumna: (tabla: string, de: string, a: string) => string | null;
  columnasDe: (tabla: string) => { nombre: string; tipo: string }[];
};
