import { marca, usePista, type Interaccion } from "./comun";
import { treemap } from "./escalas";
import { corto, etiqueta, formatear, recortar } from "./formato";

// Gráficas de «parte de un todo»: circular, treemap, embudo y cascada.

export type Porcion = { categoria: string | null; valor: number; nombre: string; otros?: boolean; clase?: string };

type Props = {
  ancho: number; alto: number; campo: string; formato?: string; porciones: Porcion[]; interaccion: Interaccion;
};

export const claseSerie = (i: number) => `s${i % 12}`;

function atributos(p: Props, x: Porcion, total: number, pista: ReturnType<typeof usePista>, clase: string) {
  const texto = [x.nombre, `${formatear(x.valor, p.formato)}${total ? ` · ${formatear(x.valor / total, "porcentaje")}` : ""}`];
  // «Otros» agrupa varias categorías: no es un valor por el que se pueda filtrar.
  if (x.otros) return { className: `marca ${clase}`, "aria-label": texto.join(". "), onMouseMove: (e: React.MouseEvent) => pista.mostrar(e, texto), onMouseLeave: pista.ocultar };
  return marca(p.interaccion, [{ campo: p.campo, valor: x.categoria }], texto, pista, clase);
}

export function Circular(p: Props & { dona: boolean; etiquetas: boolean }) {
  const pista = usePista();
  const total = p.porciones.reduce((a, x) => a + x.valor, 0);
  const lado = Math.min(p.ancho, p.alto);
  const r = lado / 2 - 6;
  const interior = p.dona ? r * 0.58 : 0;
  const cx = p.ancho / 2, cy = p.alto / 2;
  const punto = (angulo: number, radio: number) => `${cx + radio * Math.sin(angulo)},${cy - radio * Math.cos(angulo)}`;
  let inicio = 0;
  return (
    <div className="lienzo-svg" ref={pista.caja}>
      <svg width={p.ancho} height={p.alto} role="group" aria-label="Gráfica circular">
        {p.porciones.map((x, i) => {
          const barrido = total ? (x.valor / total) * Math.PI * 2 : 0;
          const a0 = inicio, a1 = inicio + Math.min(barrido, Math.PI * 2 - 0.0001);
          inicio += barrido;
          const grande = a1 - a0 > Math.PI ? 1 : 0;
          const d = interior
            ? `M${punto(a0, r)} A${r},${r} 0 ${grande} 1 ${punto(a1, r)} L${punto(a1, interior)} A${interior},${interior} 0 ${grande} 0 ${punto(a0, interior)} Z`
            : `M${cx},${cy} L${punto(a0, r)} A${r},${r} 0 ${grande} 1 ${punto(a1, r)} Z`;
          const medio = (a0 + a1) / 2;
          const [tx, ty] = punto(medio, interior ? (r + interior) / 2 : r * 0.65).split(",").map(Number);
          return (
            <g key={x.nombre}>
              <path d={d} {...atributos(p, x, total, pista, `porcion relleno ${x.clase ?? claseSerie(i)}`)} />
              {p.etiquetas && barrido > 0.35 && <text x={tx} y={ty} dy="0.32em" textAnchor="middle" className="valor dentro">{formatear(x.valor / total, "porcentaje")}</text>}
            </g>
          );
        })}
        {p.dona && <text x={cx} y={cy} dy="0.32em" textAnchor="middle" className="cifra-centro">{corto(total, p.formato)}</text>}
      </svg>
      {pista.nodo}
    </div>
  );
}

export function Treemap(p: Props) {
  const pista = usePista();
  const total = p.porciones.reduce((a, x) => a + x.valor, 0);
  const rects = treemap(p.porciones.map(x => x.valor), { x: 0, y: 0, w: p.ancho, h: p.alto });
  return (
    <div className="lienzo-svg" ref={pista.caja}>
      <svg width={p.ancho} height={p.alto} role="group" aria-label="Treemap">
        {p.porciones.map((x, i) => {
          const r = rects[i];
          return (
            <g key={x.nombre}>
              <rect x={r.x + 1} y={r.y + 1} width={Math.max(0, r.w - 2)} height={Math.max(0, r.h - 2)} {...atributos(p, x, total, pista, `relleno ${x.clase ?? claseSerie(i)}`)} />
              {r.w > 52 && r.h > 34 && (
                <>
                  <text x={r.x + 7} y={r.y + 18} className="valor dentro izquierda">{recortar(x.nombre, Math.floor(r.w / 7.5))}</text>
                  <text x={r.x + 7} y={r.y + 33} className="valor dentro izquierda suave-g">{corto(x.valor, p.formato)}</text>
                </>
              )}
            </g>
          );
        })}
      </svg>
      {pista.nodo}
    </div>
  );
}

export function Embudo(p: Props) {
  const pista = usePista();
  const maximo = Math.max(...p.porciones.map(x => x.valor), 0);
  const primero = p.porciones[0]?.valor ?? 0;
  const etiquetaAncho = Math.min(150, Math.round(p.ancho * 0.28));
  const derecha = 86;
  const w = Math.max(10, p.ancho - etiquetaAncho - derecha);
  const paso = Math.max(24, Math.min(44, p.alto / Math.max(1, p.porciones.length)));
  return (
    <div className="lienzo-svg" ref={pista.caja}>
      <svg width={p.ancho} height={paso * p.porciones.length + 4} role="group" aria-label="Embudo">
        {p.porciones.map((x, i) => {
          const ancho = maximo ? (x.valor / maximo) * w : 0;
          const yy = i * paso + 2;
          return (
            <g key={x.nombre}>
              <text x={etiquetaAncho - 8} y={yy + paso / 2} dy="0.32em" textAnchor="end" className="texto-eje">{recortar(x.nombre, Math.floor(etiquetaAncho / 7))}</text>
              <rect x={etiquetaAncho + (w - ancho) / 2} y={yy + 2} width={ancho} height={paso - 6}
                {...marca(p.interaccion, [{ campo: p.campo, valor: x.categoria }],
                  [x.nombre, formatear(x.valor, p.formato), primero ? `${formatear(x.valor / primero, "porcentaje")} del primero` : ""], pista, "barra relleno s0")} />
              <text x={etiquetaAncho + w + 6} y={yy + paso / 2 - 6} dy="0.32em" className="valor izquierda">{corto(x.valor, p.formato)}</text>
              <text x={etiquetaAncho + w + 6} y={yy + paso / 2 + 8} dy="0.32em" className="texto-eje">{primero ? formatear(x.valor / primero, "porcentaje") : ""}</text>
            </g>
          );
        })}
      </svg>
      {pista.nodo}
    </div>
  );
}

/** Cascada: cada categoría suma o resta sobre el acumulado; al final, el total. Subidas y bajadas llevan ▲ y ▼. */
export function Cascada(p: Props) {
  const pista = usePista();
  const m = { izq: 56, der: 10, sup: 18, inf: 40 };
  const w = Math.max(10, p.ancho - m.izq - m.der), h = Math.max(10, p.alto - m.sup - m.inf);
  let acumulado = 0;
  const pasos = p.porciones.map(x => { const desde = acumulado; acumulado += x.valor; return { x, desde, hasta: acumulado }; });
  const todos = [0, ...pasos.flatMap(s => [s.desde, s.hasta])];
  const d0 = Math.min(...todos), d1 = Math.max(...todos);
  const rango = d1 - d0 || 1;
  const y = (v: number) => h - ((v - d0) / rango) * h;
  const banda = w / (pasos.length + 1);
  const grosor = Math.max(2, banda * 0.66);
  const nombreCada = Math.max(1, Math.ceil((pasos.length + 1) / Math.max(1, Math.floor(w / 56))));
  return (
    <div className="lienzo-svg" ref={pista.caja}>
      <svg width={p.ancho} height={p.alto} role="group" aria-label="Cascada">
        <g transform={`translate(${m.izq},${m.sup})`}>
          <line x2={w} y1={y(0)} y2={y(0)} className="eje" />
          <text x={-6} y={y(d1)} dy="0.32em" textAnchor="end" className="texto-eje">{corto(d1, p.formato)}</text>
          <text x={-6} y={y(0)} dy="0.32em" textAnchor="end" className="texto-eje">{corto(0, p.formato)}</text>
          {pasos.map((s, i) => {
            const sube = s.x.valor >= 0;
            const arriba = y(Math.max(s.desde, s.hasta));
            return (
              <g key={s.x.nombre}>
                <rect x={banda * i + (banda - grosor) / 2} y={arriba} width={grosor} height={Math.max(1, Math.abs(y(s.desde) - y(s.hasta)))}
                  {...marca(p.interaccion, [{ campo: p.campo, valor: s.x.categoria }],
                    [s.x.nombre, `${sube ? "▲" : "▼"} ${formatear(s.x.valor, p.formato)}`, `Acumulado: ${formatear(s.hasta, p.formato)}`], pista, `barra relleno ${sube ? "sube" : "baja"}`)} />
                {banda >= 40 && <text x={banda * i + banda / 2} y={arriba - 4} textAnchor="middle" className="valor">{sube ? "▲" : "▼"} {corto(Math.abs(s.x.valor), p.formato)}</text>}
                {i % nombreCada === 0 && <text x={banda * i + banda / 2} y={h + 18} textAnchor="middle" className="texto-eje">{recortar(etiqueta(s.x.categoria), Math.max(3, Math.floor((banda * nombreCada) / 7)))}</text>}
              </g>
            );
          })}
          <rect x={banda * pasos.length + (banda - grosor) / 2} y={y(Math.max(0, acumulado))} width={grosor} height={Math.max(1, Math.abs(y(0) - y(acumulado)))}
            className="relleno total-cascada" onMouseMove={e => pista.mostrar(e, ["Total", formatear(acumulado, p.formato)])} onMouseLeave={pista.ocultar} />
          {banda >= 40 && <text x={banda * pasos.length + banda / 2} y={y(Math.max(0, acumulado)) - 4} textAnchor="middle" className="valor">{corto(acumulado, p.formato)}</text>}
          <text x={banda * pasos.length + banda / 2} y={h + 18} textAnchor="middle" className="texto-eje">Total</text>
        </g>
      </svg>
      {pista.nodo}
    </div>
  );
}
