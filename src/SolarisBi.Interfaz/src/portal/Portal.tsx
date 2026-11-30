import { useCallback, useEffect, useState } from "react";
import { api, urlLogo, type AreaPortal, type ModuloArea } from "../api";
import type { Contexto } from "../EditorModelo";
import type { VistaEditor } from "../editor/BarraEditor";
import { DialogoArea } from "./DialogoArea";
import { DialogoModulo } from "./DialogoModulo";
import { PaginaArea } from "./PaginaArea";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");

type Props = {
  esAdmin: boolean;
  /** El área abierta, que se recuerda al ir a un informe y volver. */
  areaAbierta: number | null; abrirArea: (id: number | null) => void;
  alAbrirModelo: (id: number, pestana?: VistaEditor) => void;
  alIrAModelos: () => void;
  alContexto: (c: Contexto) => void;
};

type Dialogo = { tipo: "area"; area: AreaPortal | null } | { tipo: "modulo"; area: AreaPortal; modulo: ModuloArea | null } | null;

/** El inicio: las áreas y, dentro de cada una, sus módulos (modelos con su informe). */
export function Portal({ esAdmin, areaAbierta, abrirArea, alAbrirModelo, alIrAModelos, alContexto }: Props) {
  const [areas, setAreas] = useState<AreaPortal[] | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [error, setError] = useState("");
  const cargar = useCallback(() => api.portal().then(a => { setAreas(a); setError(""); }).catch(e => setError(msj(e))), []);
  useEffect(() => { cargar(); }, [cargar]);

  const area = areas?.find(a => a.id === areaAbierta) ?? null;
  useEffect(() => {
    alContexto(area ? { titulo: area.nombre, migas: [area.nombre] } : null);
    return () => alContexto(null);
  }, [area?.nombre, alContexto]); // eslint-disable-line react-hooks/exhaustive-deps

  const alGuardar = async () => { await cargar(); setDialogo(null); };

  return (
    <div className="portal">
      {error && <div className="aviso error" role="alert">{error}</div>}
      {areas === null ? <p className="suave">Cargando el portal…</p>
        : area ? (
          <PaginaArea area={area} esAdmin={esAdmin} volver={() => abrirArea(null)} abrir={alAbrirModelo}
            anadirModulo={() => setDialogo({ tipo: "modulo", area, modulo: null })}
            editarModulo={modulo => setDialogo({ tipo: "modulo", area, modulo })} />
        ) : (
          <>
            {esAdmin && areas.length > 0 && (
              <div className="portal-acciones"><button type="button" className="btn" onClick={() => setDialogo({ tipo: "area", area: null })}>+ Nueva área</button></div>
            )}
            {areas.length === 0 && (
              <div className="tarjeta vacio portal-vacio">
                <strong>El portal todavía no tiene áreas</strong>
                <span className="suave">{esAdmin ? "Crea un área y añádele como módulos los modelos que quieras mostrar." : "Pide a un administrador que las cree."}</span>
                {esAdmin && <button type="button" className="btn principal" onClick={() => setDialogo({ tipo: "area", area: null })}>Crear la primera área</button>}
                <button type="button" className="btn" onClick={alIrAModelos}>Ir a Modelos</button>
              </div>
            )}
            <div className="rejilla-areas">
              {areas.map(a => (
                <article key={a.id} className="tarjeta-area" aria-label={a.nombre}>
                  <div className="area-logo">
                    {a.logo ? <img src={urlLogo(a)} alt={a.nombre} /> : <h2 className="area-nombre">{a.nombre}</h2>}
                  </div>
                  <p className="area-lema">{a.lema}</p>
                  {a.etiquetas.length > 0 && <ul className="area-etiquetas">{a.etiquetas.map(e => <li key={e}>{e}</li>)}</ul>}
                  <button type="button" className="boton-entrar" disabled={!a.modulos.length} aria-label={`Entrar en ${a.nombre}`} onClick={() => abrirArea(a.id)}>
                    Entrar <span aria-hidden="true">→</span>
                  </button>
                  {!a.modulos.length && <small className="suave">Todavía sin módulos</small>}
                  {esAdmin && (
                    <div className="area-admin">
                      <button type="button" className="btn compacto" onClick={() => setDialogo({ tipo: "area", area: a })}>Editar área</button>
                      <button type="button" className="btn compacto" onClick={() => setDialogo({ tipo: "modulo", area: a, modulo: null })}>+ Módulo</button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </>
        )}

      {dialogo?.tipo === "area" && (
        <DialogoArea area={dialogo.area} siguienteOrden={Math.min(999, Math.max(0, ...(areas ?? []).map(a => a.orden)) + 1)}
          cerrar={() => { setDialogo(null); cargar(); }} alGuardar={alGuardar} />
      )}
      {dialogo?.tipo === "modulo" && (
        <DialogoModulo area={dialogo.area} areas={areas ?? []} modulo={dialogo.modulo} cerrar={() => setDialogo(null)} alGuardar={alGuardar}
          alCrearDesdeDatos={(id, pestana) => { setDialogo(null); alAbrirModelo(id, pestana); }} />
      )}
    </div>
  );
}
