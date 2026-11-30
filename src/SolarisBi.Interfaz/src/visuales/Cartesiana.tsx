import { marca, usePista, type Interaccion } from "./comun";
import { dominioConCero, lineal, marcas } from "./escalas";
import { corto, etiqueta, formatear, recortar } from "./formato";
import type { Valor } from "./tipos";

export type SerieGrafica = {
  nombre: string;
  valores: (number | null)[];
  tipo: "barra" | "linea" | "area";
  clase: string;
  formato?: string;
  serieValor?: string | null;
  secundario?: boolean;
};

type Props = {
  ancho: number;
  alto: number;
  horizontal?: boolean;
  modo: "agrupado" | "apilado" | "porcentaje";
  categorias: (string | null)[];
  campoCategoria: string;
  campoSerie?: string;
  series: SerieGrafica[];
  etiquetas: boolean;
  interaccion: Interaccion;
};

/** Gráfica con dos ejes: columnas, barras, líneas, áreas y combinada. */
export function Cartesiana(p: Props) {
  const pista = usePista();
  const n = p.categorias.length;
  const horizontal = !!p.horizontal;
  const apilar = p.modo !== "agrupado";
  const porcentaje = p.modo === "porcentaje";
  const principales = p.series.filter(s => !s.secundario);
  const secundarias = p.series.filter(s => s.secundario);

  const alto = horizontal ? Math.max(p.alto, n * 24 + 40) : p.alto;
  const m = {
    izq: horizontal ? Math.min(170, Math.round(p.ancho * 0.3)) : 56,
    der: secundarias.length ? 56 : 14,
    sup: 14,
    inf: horizontal ? 26 : 40,
  };
  const w = Math.max(10, p.ancho - m.izq - m.der);
  const h = Math.max(10, alto - m.sup - m.inf);

  // Al 100 %: cada valor es su parte del total de la categoría (sobre valores absolutos).
  const apilables = principales.filter(s => s.tipo !== "linea");
  const totales = p.categorias.map((_, i) => apilables.reduce((a, s) => a + Math.abs(s.valores[i] ?? 0), 0));
  const valorEn = (s: SerieGrafica, i: number): number | null => {
    const v = s.valores[i];
    if (v === null) return null;
    return porcentaje && s.tipo !== "linea" && !s.secundario ? (totales[i] ? v / totales[i] : 0) : v;
  };

  // Tramos [desde, hasta] de cada barra o área; positivos y negativos se apilan por separado.
  const tramos = new Map<SerieGrafica, ([number, number] | null)[]>();
  const pos = p.categorias.map(() => 0), neg = p.categorias.map(() => 0);
  for (const s of apilables)
    tramos.set(s, p.categorias.map((_, i) => {
      // En un área, un hueco cuenta como cero: si no, la forma se rompe y las series apiladas encima se descuadran.
      const v = valorEn(s, i) ?? (s.tipo === "area" ? 0 : null);
      if (v === null) return null;
      if (!apilar) return [0, v];
      const base = v >= 0 ? pos : neg;
      const desde = base[i];
      base[i] += v;
      return [desde, base[i]];
    }));

  const extremos: number[] = [];
  for (const s of principales)
    p.categorias.forEach((_, i) => {
      const t = tramos.get(s)?.[i];
      if (t) extremos.push(t[0], t[1]);
      else if (s.tipo === "linea") { const v = valorEn(s, i); if (v !== null) extremos.push(v); }
    });
  const [d0, d1] = dominioConCero(extremos);
  const eje = marcas(d0, porcentaje && d1 > 0 ? 1 : d1, horizontal ? Math.max(2, Math.floor(w / 90)) : Math.max(2, Math.floor(h / 44)));
  const eje2 = (() => {
    const [a, b] = dominioConCero(secundarias.flatMap(s => s.valores));
    return marcas(a, b, eje.valores.length - 1);
  })();

  const y = horizontal ? lineal(eje.min, eje.max, 0, w) : lineal(eje.min, eje.max, h, 0);
  const y2 = lineal(eje2.min, eje2.max, h, 0);
  const banda = (horizontal ? h : w) / Math.max(1, n);
  const centro = (i: number) => banda * i + banda / 2;
  const barras = principales.filter(s => s.tipo === "barra");
  const grosor = Math.max(1, (banda * 0.72) / (apilar ? 1 : Math.max(1, barras.length)));
  const formatoEje = porcentaje ? "porcentaje" : principales[0]?.formato;
  const verEtiquetas = p.etiquetas && (horizontal ? grosor >= 12 : grosor >= 26 || (!barras.length && banda >= 44));
  const cadaCuantas = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(w / 56))));

  const punto = (s: SerieGrafica, i: number): Valor[] => [
    { campo: p.campoCategoria, valor: p.categorias[i] },
    ...(p.campoSerie && s.serieValor !== undefined ? [{ campo: p.campoSerie, valor: s.serieValor }] : []),
  ];
  const texto = (s: SerieGrafica, i: number) => {
    const real = formatear(s.valores[i], s.formato);
    const parte = porcentaje && s.tipo !== "linea" && !s.secundario ? ` (${formatear(valorEn(s, i), "porcentaje")})` : "";
    return [etiqueta(p.categorias[i]), `${s.nombre}: ${real}${parte}`];
  };

  const rutaLinea = (s: SerieGrafica, escala: (v: number) => number) => {
    let d = "", abierta = false;
    p.categorias.forEach((_, i) => {
      const t = tramos.get(s)?.[i];
      const v = t ? t[1] : valorEn(s, i);
      if (v === null) { abierta = false; return; }
      d += `${abierta ? "L" : "M"}${centro(i)},${escala(v)} `;
      abierta = true;
    });
    return d;
  };
  const rutaArea = (s: SerieGrafica) => {
    const ts = tramos.get(s)!;
    const idx = p.categorias.map((_, i) => i).filter(i => ts[i]);
    if (!idx.length) return "";
    return "M" + idx.map(i => `${centro(i)},${y(ts[i]![1])}`).join(" L") + " L" + [...idx].reverse().map(i => `${centro(i)},${y(ts[i]![0])}`).join(" L") + " Z";
  };

  return (
    <div className="lienzo-svg" ref={pista.caja} style={{ maxHeight: horizontal ? 460 : undefined }}>
      <svg width={p.ancho} height={alto} role="group" aria-label="Gráfica">
        <g transform={`translate(${m.izq},${m.sup})`}>
          {eje.valores.map(v => horizontal ? (
            <g key={v} transform={`translate(${y(v)},0)`}>
              <line y2={h} className={v === 0 ? "eje" : "rejilla-g"} />
              <text y={h + 16} textAnchor="middle" className="texto-eje">{corto(v, formatoEje)}</text>
            </g>
          ) : (
            <g key={v} transform={`translate(0,${y(v)})`}>
              <line x2={w} className={v === 0 ? "eje" : "rejilla-g"} />
              <text x={-6} dy="0.32em" textAnchor="end" className="texto-eje">{corto(v, formatoEje)}</text>
            </g>
          ))}
          {secundarias.length > 0 && !horizontal && eje2.valores.map(v => (
            <text key={v} x={w + 6} y={y2(v)} dy="0.32em" className="texto-eje">{corto(v, secundarias[0].formato)}</text>
          ))}

          {p.categorias.map((c, i) => horizontal ? (
            <text key={i} x={-8} y={centro(i)} dy="0.32em" textAnchor="end" className="texto-eje">
              <title>{etiqueta(c)}</title>{recortar(etiqueta(c), Math.floor((m.izq - 10) / 7))}
            </text>
          ) : i % cadaCuantas === 0 ? (
            <text key={i} x={centro(i)} y={h + 18} textAnchor="middle" className="texto-eje">
              <title>{etiqueta(c)}</title>{recortar(etiqueta(c), Math.max(3, Math.floor((banda * cadaCuantas) / 7)))}
            </text>
          ) : null)}

          {principales.filter(s => s.tipo === "area").map(s => <path key={s.nombre} d={rutaArea(s)} className={`area ${s.clase}`} />)}
          {p.series.length === 1 && p.series[0].tipo === "linea" && n > 1 && p.series[0].valores.every(x => x !== null && x >= 0) && (
            <path d={`${rutaLinea(p.series[0], y)} L${centro(n - 1)},${y(0)} L${centro(0)},${y(0)} Z`} className={`area-suave relleno ${p.series[0].clase}`} />
          )}

          {barras.map((s, k) => p.categorias.map((_, i) => {
            const t = tramos.get(s)![i];
            if (!t) return null;
            const a = y(t[0]), b = y(t[1]);
            const desplaza = banda * i + (banda - grosor * (apilar ? 1 : barras.length)) / 2 + (apilar ? 0 : grosor * k);
            const r = horizontal
              ? { x: Math.min(a, b), y: desplaza, width: Math.abs(b - a), height: grosor }
              : { x: desplaza, y: Math.min(a, b), width: grosor, height: Math.abs(b - a) };
            const v = valorEn(s, i)!;
            return (
              <g key={`${s.nombre}-${i}`}>
                <rect {...r} {...marca(p.interaccion, punto(s, i), texto(s, i), pista, `barra relleno ${s.clase}`)} />
                {verEtiquetas && (apilar ? (horizontal ? r.width : r.height) > 16 : true) && (
                  <text className={apilar ? "valor dentro" : "valor"} textAnchor={horizontal && !apilar ? (v < 0 ? "end" : "start") : "middle"}
                    x={horizontal ? (apilar ? r.x + r.width / 2 : v < 0 ? r.x - 4 : r.x + r.width + 4) : r.x + r.width / 2}
                    y={horizontal ? r.y + r.height / 2 : apilar ? r.y + r.height / 2 : v < 0 ? r.y + r.height + 12 : r.y - 4}
                    dy={horizontal || apilar ? "0.32em" : undefined}>
                    {corto(v, porcentaje ? "porcentaje" : s.formato)}
                  </text>
                )}
              </g>
            );
          }))}

          {p.series.filter(s => s.tipo !== "barra").map(s => {
            const escala = s.secundario ? y2 : y;
            return (
              <g key={s.nombre}>
                <path d={rutaLinea(s, escala)} className={`linea ${s.clase}`} />
                {p.categorias.map((_, i) => {
                  const t = tramos.get(s)?.[i];
                  const v = t ? t[1] : valorEn(s, i);
                  if (v === null || s.valores[i] === null) return null; // sin dato no hay punto que pulsar
                  return (
                    <g key={i}>
                      <circle cx={centro(i)} cy={escala(v)} r={n > 60 ? 2.5 : 4} {...marca(p.interaccion, punto(s, i), texto(s, i), pista, `punto relleno ${s.clase}`)} />
                      {verEtiquetas && !barras.length && p.series.length <= 2 && (
                        <text x={centro(i)} y={escala(v) - 9} textAnchor="middle" className="valor">{corto(valorEn(s, i)!, s.formato)}</text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
        </g>
      </svg>
      {pista.nodo}
    </div>
  );
}
