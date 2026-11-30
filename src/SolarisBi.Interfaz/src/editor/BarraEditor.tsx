import type { EstadoActualizacion } from "../api";
import { fechaHora } from "../Modelos";
import { Icono } from "./Iconos";

export type VistaEditor = "informe" | "tablas" | "relaciones" | "medidas" | "consulta";
export const VISTAS: [VistaEditor, string][] = [
  ["informe", "Informe"], ["tablas", "Tablas"], ["relaciones", "Relaciones"], ["medidas", "Medidas"], ["consulta", "Probar consulta"],
];
const INTERVALOS = [[0, "Solo manual"], [15, "Cada 15 min"], [30, "Cada 30 min"], [60, "Cada hora"], [360, "Cada 6 horas"], [1440, "Cada día"]] as const;

type Props = {
  nombre: string; cambiarNombre: (n: string) => void;
  intervalo: number; cambiarIntervalo: (n: number) => void;
  puedeEditar: boolean; sucio: boolean; ocupado: boolean;
  estado: EstadoActualizacion | null;
  historialAbierto: boolean;
  alVolver: () => void; alObtenerDatos: () => void; alActualizar: () => void; alGuardar: () => void; alHistorial: () => void;
  vista: VistaEditor; cambiarVista: (v: VistaEditor) => void;
};

/** La cinta del editor: acciones del modelo y cambio de vista. */
export function BarraEditor(p: Props) {
  const act = p.estado?.actualizacion;
  return (
    <>
      <div className="cinta">
        <button type="button" className="btn" onClick={p.alVolver}>← Modelos</button>
        <input className="cinta-nombre" aria-label="Nombre del modelo" value={p.nombre} disabled={!p.puedeEditar} onChange={e => p.cambiarNombre(e.target.value)} />
        <div className="cinta-acciones">
          {p.puedeEditar && <button type="button" className="btn principal boton-icono" onClick={p.alObtenerDatos}><Icono n="datos" /> Obtener datos</button>}
          {p.puedeEditar && <button type="button" className="btn boton-icono" onClick={p.alActualizar} disabled={p.ocupado}><Icono n="actualizar" /> Actualizar datos</button>}
          {p.puedeEditar && <button type="button" className="btn boton-icono" onClick={p.alGuardar} disabled={!p.sucio}><Icono n="guardar" /> Guardar{p.sucio ? " *" : ""}</button>}
          <button type="button" className="btn" onClick={p.alHistorial} aria-expanded={p.historialAbierto}>{p.historialAbierto ? "Ocultar historial" : "Historial"}</button>
          <select aria-label="Cada cuánto se actualizan los datos" value={p.intervalo} disabled={!p.puedeEditar} onChange={e => p.cambiarIntervalo(Number(e.target.value))}>
            {INTERVALOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </div>
      </div>
      <div className="cinta-vistas">
        <nav className="pestanas secundarias" aria-label="Vistas del modelo">
          {VISTAS.map(([k, t]) => <button key={k} type="button" aria-current={p.vista === k ? "page" : undefined} onClick={() => p.cambiarVista(k)}>{t}</button>)}
        </nav>
        <div className="cinta-estado" role="status">
          {act && <span className={`estado ${act.estado === "en cola" ? "encurso" : act.estado.replace(" ", "")}`}>{act.estado}</span>}
          <span className="suave">{p.estado?.cargado ? `Datos en memoria desde ${fechaHora(p.estado.cargadoEn)}` : "Datos sin cargar"}{act?.mensaje ? ` · ${act.mensaje}` : ""}</span>
        </div>
      </div>
    </>
  );
}
