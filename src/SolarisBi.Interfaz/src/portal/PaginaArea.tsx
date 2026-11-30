import { urlLogo, type AreaPortal, type ModuloArea } from "../api";
import { IconoModulo } from "../editor/Iconos";
import { iniciales, textoEstado } from "./textos";

type Props = {
  area: AreaPortal; esAdmin: boolean; volver: () => void; abrir: (modeloId: number) => void;
  anadirModulo: () => void; editarModulo: (m: ModuloArea) => void;
};

/** «Módulos de análisis y reportes» de un área. Cada tarjeta dice si sus datos ya están cargados. */
export function PaginaArea({ area, esAdmin, volver, abrir, anadirModulo, editarModulo }: Props) {
  const n = area.modulos.length;
  return (
    <>
      <p><button type="button" className="btn" onClick={volver}>← Áreas</button></p>
      <header className="area-cab">
        <div className="area-cab-logo">{area.logo ? <img src={urlLogo(area)} alt="" /> : <span aria-hidden="true">{iniciales(area.nombre)}</span>}</div>
        <div className="area-cab-texto">
          <span className="antetitulo">{n} {n === 1 ? "informe" : "informes"}</span>
          <h2>Módulos de análisis y reportes</h2>
          <p className="suave">{area.lema ? `${area.lema} ` : ""}Cada tarjeta dice si sus datos ya están cargados.</p>
        </div>
      </header>
      <div className="rejilla-modulos">
        {area.modulos.map(m => (
          <article key={m.modeloId} className="tarjeta-modulo" aria-label={m.nombre}>
            <div className="modulo-cab">
              <span className="modulo-icono"><IconoModulo nombre={m.icono} /></span>
              <span className="modulo-tipo">{m.tipo}</span>
            </div>
            <span className="antetitulo">{area.nombre}</span>
            <h3>{m.nombre}</h3>
            <p className="modulo-descripcion">{m.descripcion}</p>
            <div className="modulo-pie">
              <div>
                <p className={`modulo-estado ${m.cargado ? "cargado" : ""}`}><i aria-hidden="true" />{textoEstado(m.cargado, m.cargadoEn)}</p>
                {m.origen && <p className="modulo-origen">{m.origen}</p>}
              </div>
              {/* Su zona pulsable cubre toda la tarjeta. */}
              <button type="button" className="modulo-flecha" aria-label={`Abrir «${m.nombre}»`} onClick={() => abrir(m.modeloId)}><span aria-hidden="true">→</span></button>
            </div>
            {esAdmin && <button type="button" className="btn compacto modulo-editar" onClick={() => editarModulo(m)}>Editar módulo</button>}
          </article>
        ))}
        {esAdmin && <button type="button" className="tarjeta-modulo anadir" onClick={anadirModulo}>+ Añadir módulo</button>}
        {n === 0 && !esAdmin && <p className="suave">Esta área todavía no tiene módulos.</p>}
      </div>
    </>
  );
}
