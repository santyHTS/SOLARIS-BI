import type { Analisis } from "./api";

function Lista({ titulo, items }: { titulo: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="tarjeta">
      <h3>{titulo} <span className="suave">({items.length})</span></h3>
      <ul className="lista-plana">{items.map(i => <li key={i}>{i}</li>)}</ul>
    </div>
  );
}

/** Muestra lo que el análisis detectó en el Markdown. React escapa todo el texto: nunca se inyecta HTML. */
export function VistaAnalisis({ a }: { a: Analisis }) {
  return (
    <div>
      {a.secretosTachados > 0 && (
        <div className="aviso atencion" role="alert">
          Se tacharon {a.secretosTachados} posibles secretos del documento. Configúralos en Conexiones, no en el Markdown.
        </div>
      )}
      {a.avisos.filter(x => !x.startsWith("Se tacharon")).map(x => <div className="aviso" key={x}>{x}</div>)}

      <div className="seccion cols-2">
        <div className="tarjeta">
          <h3>Fuentes de datos detectadas</h3>
          {a.fuentes.length
            ? <div className="etiquetas">{a.fuentes.map(f => <span className="etiqueta" key={f.tipo}>{f.tipo}</span>)}</div>
            : <p className="suave">Ninguna.</p>}
        </div>
        <div className="tarjeta">
          <h3>Visualizaciones mencionadas</h3>
          {a.visualizaciones.length
            ? <div className="etiquetas">{a.visualizaciones.map(v => <span className="etiqueta" key={v}>{v}</span>)}</div>
            : <p className="suave">Ninguna.</p>}
        </div>
      </div>

      <div className="seccion cols-2">
        <div className="tarjeta">
          <h3>Tablas mencionadas ({a.tablas.length})</h3>
          {a.tablas.length ? (
            <table className="datos"><thead><tr><th>Tabla</th></tr></thead>
              <tbody>{a.tablas.map(t => <tr key={t.nombre}><td>{t.nombre}</td></tr>)}</tbody></table>
          ) : <p className="suave">Ninguna.</p>}
        </div>
        <Lista titulo="Variables de entorno" items={a.variablesEntorno} />
      </div>

      <div className="seccion cols-2">
        <Lista titulo="Módulos" items={a.modulos} />
        <Lista titulo="Reglas" items={a.reglas} />
      </div>

      <div className="seccion tarjeta">
        <h3>Estructura del documento ({a.secciones.length} secciones)</h3>
        <ul className="lista-plana">
          {a.secciones.map((s, i) => <li key={i}>{"– ".repeat(Math.max(0, s.nivel - 1))}{s.titulo}</li>)}
        </ul>
      </div>
    </div>
  );
}
