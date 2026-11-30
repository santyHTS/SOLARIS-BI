import type { Relacion } from "../api";

type Props = {
  r: Relacion;
  /** Lo que dijo la última carga de datos sobre esta relación. */
  estado?: { valida: boolean; mensaje: string; huerfanas: number };
  puedeEditar: boolean;
  cambiar: (r: Relacion) => void; eliminar: () => void; cerrar: () => void;
};

/** La relación pulsada en el diagrama: qué une, cómo filtra y cómo se cambia. */
export function FichaRelacion({ r, estado, puedeEditar, cambiar, eliminar, cerrar }: Props) {
  const poner = (p: Partial<Relacion>) => cambiar({ ...r, ...p });
  return (
    <aside className="tarjeta ficha-relacion" aria-label="Relación seleccionada">
      <header>
        <h3>Relación</h3>
        <button type="button" className="btn compacto" aria-label="Cerrar la ficha de la relación" onClick={cerrar}>✕</button>
      </header>
      <dl>
        <dt>{r.cardinalidad === "uno-uno" ? "Desde (uno)" : "Desde (muchos)"}</dt><dd><code>{r.desdeTabla}[{r.desdeColumna}]</code></dd>
        <dt>Hacia (uno)</dt><dd><code>{r.haciaTabla}[{r.haciaColumna}]</code></dd>
        <dt>Estado</dt>
        <dd>
          {!estado ? <span className="suave">sin comprobar: actualiza los datos</span>
            : estado.valida ? <><span className="estado ok">válida</span>{estado.huerfanas > 0 ? ` · ${estado.huerfanas.toLocaleString("es-ES")} filas sin correspondencia` : ""}</>
            : <><span className="estado error">inválida</span> {estado.mensaje}</>}
        </dd>
      </dl>
      <label className="campo">Cardinalidad
        <select value={r.cardinalidad} disabled={!puedeEditar} onChange={e => poner({ cardinalidad: e.target.value })}>
          <option value="muchos-uno">muchos a uno</option><option value="uno-uno">uno a uno</option>
        </select>
      </label>
      <label className="campo">Dirección del filtro
        <select value={r.direccion} disabled={!puedeEditar} onChange={e => poner({ direccion: e.target.value })}>
          <option value="simple">simple (del lado «uno» al otro)</option><option value="doble">doble</option>
        </select>
      </label>
      <label className="casilla"><input type="checkbox" checked={r.activa} disabled={!puedeEditar} onChange={e => poner({ activa: e.target.checked })} /> Activa (si no, la línea se ve discontinua)</label>
      {puedeEditar && (
        <div className="ficha-relacion-pie">
          <button type="button" className="btn" onClick={() => poner({ desdeTabla: r.haciaTabla, desdeColumna: r.haciaColumna, haciaTabla: r.desdeTabla, haciaColumna: r.desdeColumna })}>Invertir</button>
          <button type="button" className="btn" onClick={eliminar}>Eliminar relación</button>
        </div>
      )}
    </aside>
  );
}
