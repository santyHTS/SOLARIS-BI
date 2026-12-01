import type { EstadoActualizacion } from "../api";
import { fechaHora } from "../Modelos";
import { Icono, type NombreIcono } from "./Iconos";

export type VistaEditor = "informe" | "tablas" | "relaciones" | "medidas";
/** «editor»: se construye el informe; «publicado»: se ve tal y como lo verán los lectores. */
export type ModoInforme = "editor" | "publicado";
/** Vistas del modelo, en la barra lateral: el informe y, aparte, las tres vistas del modelo de datos. */
export const VISTAS: [VistaEditor, string, NombreIcono][] = [
  ["informe", "Informe", "vistaInforme"], ["tablas", "Tablas", "vistaTablas"], ["relaciones", "Relaciones", "vistaModelo"], ["medidas", "Medidas", "vistaMedidas"],
];
const INTERVALOS = [[0, "Solo manual"], [15, "Cada 15 min"], [30, "Cada 30 min"], [60, "Cada hora"], [360, "Cada 6 horas"], [1440, "Cada día"]] as const;

type Props = {
  nombre: string; cambiarNombre: (n: string) => void;
  intervalo: number; cambiarIntervalo: (n: number) => void;
  puedeEditar: boolean; sucio: boolean; ocupado: boolean;
  estado: EstadoActualizacion | null;
  historialAbierto: boolean;
  modo: ModoInforme;
  /** Sin él (lectores) no hay selector: solo existe la vista publicada. */
  cambiarModo?: (m: ModoInforme) => void;
  /** Vista publicada: el informe a pantalla completa. */
  alPresentar?: () => void;
  alVolver: () => void; alObtenerDatos: () => void; alActualizar: () => void; alGuardar: () => void; alHistorial: () => void;
  /** Solo el propietario: quién puede ver o editar este informe. */
  acceso?: { abierto: boolean; alternar: () => void };
};

/** La cinta del editor: acciones del modelo y estado de los datos. En la vista publicada solo quedan el nombre y el estado. */
export function BarraEditor(p: Props) {
  const act = p.estado?.actualizacion;
  const editando = p.puedeEditar && p.modo === "editor";
  return (
    <div className={`cinta${p.modo === "publicado" ? " cinta-publicada" : ""}`}>
      <button type="button" className="btn" onClick={p.alVolver}>← Modelos</button>
      {editando
        ? <input className="cinta-nombre" aria-label="Nombre del modelo" value={p.nombre} onChange={e => p.cambiarNombre(e.target.value)} />
        : <h1 className="cinta-titulo">{p.nombre}</h1>}
      {p.cambiarModo ? <SelectorModo modo={p.modo} cambiar={p.cambiarModo} /> : <span className="chip-lectura" title="Tienes acceso de Lector a este informe">Solo lectura</span>}
      <div className="cinta-estado" role="status">
        {act && <span className={`estado ${act.estado === "en cola" ? "encurso" : act.estado.replace(" ", "")}`}>{act.estado}</span>}
        <span className="suave">{!p.estado?.cargado ? "Datos sin cargar"
          : editando ? `Datos en memoria desde ${fechaHora(p.estado.cargadoEn)}` : `Datos actualizados el ${fechaHora(p.estado.cargadoEn)}`}
          {editando && act?.mensaje ? ` · ${act.mensaje}` : ""}</span>
      </div>
      {editando && (
        <div className="cinta-acciones">
          <button type="button" className="btn principal boton-icono" onClick={p.alObtenerDatos}><Icono n="datos" /> Obtener datos</button>
          <button type="button" className="btn boton-icono" onClick={p.alActualizar} disabled={p.ocupado}><Icono n="actualizar" /> Actualizar datos</button>
          <button type="button" className="btn boton-icono" onClick={p.alGuardar} disabled={!p.sucio}><Icono n="guardar" /> Guardar{p.sucio ? " *" : ""}</button>
          <button type="button" className="btn" onClick={p.alHistorial} aria-expanded={p.historialAbierto}>{p.historialAbierto ? "Ocultar historial" : "Historial"}</button>
          {p.acceso && <button type="button" className="btn" aria-expanded={p.acceso.abierto} onClick={p.acceso.alternar}>Acceso</button>}
          <select aria-label="Cada cuánto se actualizan los datos" value={p.intervalo} onChange={e => p.cambiarIntervalo(Number(e.target.value))}>
            {INTERVALOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </div>
      )}
      {p.modo === "publicado" && (
        <div className="cinta-acciones">
          {p.puedeEditar && p.sucio && <button type="button" className="btn principal boton-icono" onClick={p.alGuardar}><Icono n="guardar" /> Guardar para publicar</button>}
          <button type="button" className="btn" onClick={() => window.print()}>Imprimir</button>
          {p.alPresentar && <button type="button" className="btn" onClick={p.alPresentar} title="El informe a pantalla completa (Esc para salir)">Presentar</button>}
        </div>
      )}
    </div>
  );
}

/** Dos botones unidos: «Editor» para construir y «Publicado» para ver el informe como lo verán los demás. */
function SelectorModo({ modo, cambiar }: { modo: ModoInforme; cambiar: (m: ModoInforme) => void }) {
  return (
    <div className="selector-modo" role="group" aria-label="Vista del informe">
      <button type="button" aria-pressed={modo === "editor"} onClick={() => cambiar("editor")} title="Construir y cambiar el informe">
        <Icono n="lapiz" /> Editor</button>
      <button type="button" aria-pressed={modo === "publicado"} onClick={() => cambiar("publicado")} title="Ver el informe como lo verán los lectores">
        <Icono n="ojo" /> Publicado</button>
    </div>
  );
}

/** Barra lateral con un icono por vista (con su nombre al pasar por encima y para lectores de pantalla). */
export function CarrilVistas({ vista, cambiar }: { vista: VistaEditor; cambiar: (v: VistaEditor) => void }) {
  return (
    <nav className="carril-vistas" aria-label="Vistas del modelo">
      {VISTAS.map(([k, t, icono], i) => (
        <button key={k} type="button" className={i === 1 ? "separado" : ""} aria-current={vista === k ? "page" : undefined} title={t} aria-label={t} onClick={() => cambiar(k)}>
          <Icono n={icono} tam={24} />
        </button>
      ))}
    </nav>
  );
}
