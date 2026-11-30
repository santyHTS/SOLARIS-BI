import { useState } from "react";
import { api, urlLogo, type AreaPortal } from "../api";
import { Dialogo } from "./Dialogo";
import { leerEtiquetas } from "./textos";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");

type Props = { area: AreaPortal | null; siguienteOrden: number; cerrar: () => void; alGuardar: () => Promise<void> };

/** Crear o editar un área: nombre, lema, etiquetas, orden y logo. */
export function DialogoArea({ area, siguienteOrden, cerrar, alGuardar }: Props) {
  const [nombre, setNombre] = useState(area?.nombre ?? "");
  const [lema, setLema] = useState(area?.lema ?? "");
  const [etiquetas, setEtiquetas] = useState(area?.etiquetas.join(", ") ?? "");
  const [orden, setOrden] = useState(area?.orden ?? siguienteOrden);
  const [logo, setLogo] = useState<File | null>(null);
  const [quitar, setQuitar] = useState(false);
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // Si el área se creó pero el logo falló, al reintentar se edita la que ya existe.
  const [creada, setCreada] = useState<number | null>(null);

  async function guardar(e: React.FormEvent) {
    e.preventDefault(); setError(""); setOcupado(true);
    try {
      const datos = { nombre, lema, etiquetas: leerEtiquetas(etiquetas), orden };
      let id = area?.id ?? creada;
      if (id == null) { id = (await api.crearArea(datos)).id; setCreada(id); }
      else await api.editarArea(id, datos);
      if (logo) await api.subirLogo(id, logo);
      else if (quitar && area?.logo) await api.quitarLogo(id);
      await alGuardar();
    } catch (x) { setError(msj(x)); setOcupado(false); }
  }

  async function borrar() {
    if (!area) return;
    setOcupado(true); setError("");
    try { await api.borrarArea(area.id); await alGuardar(); }
    catch (x) { setError(msj(x)); setOcupado(false); }
  }

  return (
    <Dialogo titulo={area ? `Editar «${area.nombre}»` : "Nueva área"} cerrar={cerrar}>
      <form onSubmit={guardar}>
        {error && <div className="aviso error" role="alert">{error}</div>}
        <label className="campo">Nombre<input value={nombre} onChange={e => setNombre(e.target.value)} required minLength={2} maxLength={60} /></label>
        <label className="campo">Lema<input value={lema} onChange={e => setLema(e.target.value)} maxLength={140} /></label>
        <label className="campo">Etiquetas, separadas por comas
          <input value={etiquetas} onChange={e => setEtiquetas(e.target.value)} placeholder="Técnico, Masivo, BO" />
        </label>
        <label className="campo">Orden en el portal<input type="number" min={0} max={999} value={orden} onChange={e => setOrden(Number(e.target.value))} /></label>
        <label className="campo">Logo (PNG, JPG o WebP, hasta 1 MB)
          <input type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={e => { setLogo(e.target.files?.[0] ?? null); setQuitar(false); }} />
          <small className="suave">Sin logo se muestra el nombre del área.</small>
        </label>
        {area?.logo && !logo && (
          <div className="logo-actual">
            <img src={urlLogo(area)} alt={`Logo actual de ${area.nombre}`} />
            <label className="casilla"><input type="checkbox" checked={quitar} onChange={e => setQuitar(e.target.checked)} /> Quitar el logo</label>
          </div>
        )}
        <div className="dialogo-pie">
          {area && (confirmarBorrado
            ? <button type="button" className="btn" onClick={borrar} disabled={ocupado}>Confirmar: eliminar el área (sus modelos se conservan)</button>
            : <button type="button" className="btn" onClick={() => setConfirmarBorrado(true)} disabled={ocupado}>Eliminar área</button>)}
          <span />
          <button type="button" className="btn" onClick={cerrar} disabled={ocupado}>Cancelar</button>
          <button className="btn principal" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </Dialogo>
  );
}
