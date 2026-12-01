using System.Globalization;
using System.Text;
using SolarisBi.Aplicacion.Motor;

namespace SolarisBi.Infraestructura.Motor.Expresiones;

// ---------- Árbol ----------
public abstract record Nodo(int Pos);
public record Num(string Texto, int Pos) : Nodo(Pos);
public record Txt(string Valor, int Pos) : Nodo(Pos);
public record Logico(bool Valor, int Pos) : Nodo(Pos);
/// <summary>Tabla[Columna]</summary>
public record Col(string Tabla, string Nombre, int Pos) : Nodo(Pos);
/// <summary>[Nombre] suelto: columna de la fila actual (columnas calculadas) o medida (medidas).</summary>
public record Ref(string Nombre, int Pos) : Nodo(Pos);
/// <summary>Nombre suelto (una tabla): solo vale como argumento de COUNTROWS, ALL y similares.</summary>
public record Nombre(string Texto, int Pos) : Nodo(Pos);
public record Llamada(string Nombre, List<Nodo> Args, int Pos) : Nodo(Pos);
public record Binario(string Op, Nodo Izq, Nodo Der, int Pos) : Nodo(Pos);
public record Unario(string Op, Nodo E, int Pos) : Nodo(Pos);
public record EnLista(Nodo E, List<Nodo> Items, int Pos) : Nodo(Pos);

// ---------- Léxico ----------
enum T { Num, Txt, Ident, Quoted, Corchete, Op, Fin }
record Token(T Tipo, string Texto, int Pos);

static class Lexico
{
    public static List<Token> Tokenizar(string s)
    {
        var r = new List<Token>();
        int i = 0;
        while (i < s.Length)
        {
            char c = s[i];
            if (char.IsWhiteSpace(c)) { i++; continue; }
            int ini = i;
            if (char.IsDigit(c) || (c == '.' && i + 1 < s.Length && char.IsDigit(s[i + 1])))
            {
                while (i < s.Length && (char.IsDigit(s[i]) || s[i] == '.')) i++;
                var txt = s[ini..i];
                if (txt.Count(x => x == '.') > 1) throw new ErrorModelo($"Número no válido: {txt}", ini);
                r.Add(new Token(T.Num, txt, ini)); continue;
            }
            if (c == '"') { r.Add(new Token(T.Txt, Delimitado(s, ref i, '"', "texto"), ini)); continue; }
            if (c == '\'') { r.Add(new Token(T.Quoted, Delimitado(s, ref i, '\'', "nombre de tabla"), ini)); continue; }
            if (c == '[')
            {
                i++; var sb = new StringBuilder();
                while (true)
                {
                    if (i >= s.Length) throw new ErrorModelo("Falta cerrar el corchete «]».", ini);
                    if (s[i] == ']') { if (i + 1 < s.Length && s[i + 1] == ']') { sb.Append(']'); i += 2; continue; } i++; break; }
                    sb.Append(s[i++]);
                }
                r.Add(new Token(T.Corchete, sb.ToString(), ini)); continue;
            }
            if (char.IsLetter(c) || c == '_')
            {
                while (i < s.Length && (char.IsLetterOrDigit(s[i]) || s[i] == '_' || s[i] == '.')) i++;
                r.Add(new Token(T.Ident, s[ini..i], ini)); continue;
            }
            string? op = null;
            foreach (var d in new[] { "<>", "<=", ">=", "!=", "&&", "||" })
                if (string.CompareOrdinal(s, i, d, 0, 2) == 0) { op = d; break; }
            op ??= "+-*/%&=<>(),{}".Contains(c) ? c.ToString() : null;
            if (op is null) throw new ErrorModelo($"Carácter no permitido: «{c}».", i);
            i += op.Length;
            r.Add(new Token(T.Op, op == "!=" ? "<>" : op == "&&" ? "AND" : op == "||" ? "OR" : op, ini));
        }
        r.Add(new Token(T.Fin, "", s.Length));
        return r;
    }

    static string Delimitado(string s, ref int i, char q, string que)
    {
        int ini = i++; var sb = new StringBuilder();
        while (true)
        {
            if (i >= s.Length) throw new ErrorModelo($"Falta cerrar el {que} (comilla «{q}»).", ini);
            if (s[i] == q) { if (i + 1 < s.Length && s[i + 1] == q) { sb.Append(q); i += 2; continue; } i++; break; }
            sb.Append(s[i++]);
        }
        return sb.ToString();
    }
}

// ---------- Sintaxis ----------
public static class Analizador
{
    public static Nodo Analizar(string texto)
    {
        if (string.IsNullOrWhiteSpace(texto)) throw new ErrorModelo("La expresión está vacía.", 0);
        if (texto.Length > 4000) throw new ErrorModelo("La expresión es demasiado larga (máx. 4000 caracteres).", 0);
        var p = new Parser(Lexico.Tokenizar(texto));
        var n = p.Expresion();
        if (p.Actual.Tipo != T.Fin) throw new ErrorModelo($"Sobra «{p.Actual.Texto}» al final de la expresión.", p.Actual.Pos);
        return n;
    }

    sealed class Parser
    {
        readonly List<Token> _t; int _i;
        public Parser(List<Token> t) { _t = t; }
        public Token Actual => _t[_i];
        Token Sig() => _t[_i++];
        bool Es(string op) => Actual.Tipo == T.Op && Actual.Texto == op;
        bool EsPalabra(string p) => Actual.Tipo == T.Ident && Actual.Texto.Equals(p, StringComparison.OrdinalIgnoreCase);
        /// <summary>
        /// Palabra clave: la de DAX o la española (y, o, no, en). La española no lo es si va pegada a un corchete, porque entonces
        /// es una tabla que se llama así («Y[Columna]»); con un espacio delante del corchete es la palabra («y [Medida]»).
        /// </summary>
        bool EsClave(string ingles, string espanol)
        {
            if (EsPalabra(ingles)) return true;
            if (!EsPalabra(espanol)) return false;
            var sig = _t[Math.Min(_i + 1, _t.Count - 1)];
            return !(sig.Tipo == T.Corchete && sig.Pos == Actual.Pos + Actual.Texto.Length);
        }
        void Esperar(string op) { if (!Es(op)) throw new ErrorModelo($"Se esperaba «{op}» y se encontró «{(Actual.Tipo == T.Fin ? "fin de la expresión" : Actual.Texto)}».", Actual.Pos); _i++; }

        public Nodo Expresion() => O();

        Nodo O()
        {
            var l = Y();
            while (EsClave("OR", "O") || Es("OR")) { var t = Sig(); l = new Binario("OR", l, Y(), t.Pos); }
            return l;
        }
        Nodo Y()
        {
            var l = No();
            while (EsClave("AND", "Y") || Es("AND")) { var t = Sig(); l = new Binario("AND", l, No(), t.Pos); }
            return l;
        }
        Nodo No()
        {
            if (EsClave("NOT", "NO")) { var t = Sig(); return new Unario("NOT", No(), t.Pos); }
            return Comparacion();
        }
        Nodo Comparacion()
        {
            var l = Suma();
            if (EsClave("IN", "EN"))
            {
                var t = Sig();
                bool llave = Es("{");
                if (!llave && !Es("(")) throw new ErrorModelo("Después de IN va una lista entre llaves o paréntesis.", Actual.Pos);
                _i++;
                var items = new List<Nodo>();
                if (!Es(llave ? "}" : ")")) do { items.Add(Expresion()); } while (Es(",") && Sig() != null);
                Esperar(llave ? "}" : ")");
                return new EnLista(l, items, t.Pos);
            }
            foreach (var op in new[] { "=", "<>", "<=", ">=", "<", ">" })
                if (Es(op)) { var t = Sig(); return new Binario(op, l, Suma(), t.Pos); }
            return l;
        }
        Nodo Suma()
        {
            var l = Producto();
            while (Es("+") || Es("-") || Es("&")) { var t = Sig(); l = new Binario(t.Texto, l, Producto(), t.Pos); }
            return l;
        }
        Nodo Producto()
        {
            var l = Unitario();
            while (Es("*") || Es("/") || Es("%")) { var t = Sig(); l = new Binario(t.Texto, l, Unitario(), t.Pos); }
            return l;
        }
        Nodo Unitario()
        {
            if (Es("-")) { var t = Sig(); return new Unario("-", Unitario(), t.Pos); }
            if (Es("+")) { Sig(); return Unitario(); }
            return Primario();
        }
        Nodo Primario()
        {
            var t = Actual;
            switch (t.Tipo)
            {
                case T.Num: _i++; return new Num(t.Texto, t.Pos);
                case T.Txt: _i++; return new Txt(t.Texto, t.Pos);
                case T.Corchete: _i++; return new Ref(t.Texto, t.Pos);
                case T.Quoted:
                    _i++;
                    if (Actual.Tipo != T.Corchete) return new Nombre(t.Texto, t.Pos);
                    return new Col(t.Texto, Sig().Texto, t.Pos);
                case T.Ident:
                    _i++;
                    if (Actual.Tipo != T.Corchete && !Es("("))
                    {
                        if (FuncionesEspanol.Normalizar(t.Texto) is "TRUE" or "VERDADERO") return new Logico(true, t.Pos);
                        if (FuncionesEspanol.Normalizar(t.Texto) is "FALSE" or "FALSO") return new Logico(false, t.Pos);
                    }
                    if (Es("("))
                    {
                        _i++;
                        var args = new List<Nodo>();
                        if (!Es(")")) do { args.Add(Expresion()); } while (Es(",") && Sig() != null);
                        Esperar(")");
                        // Se escriben en español (o con el nombre de DAX): por dentro, siempre el nombre interno.
                        var nombre = FuncionesEspanol.Motor(t.Texto);
                        // «suma(V[Importe], V[Zona] = "Norte")»: los argumentos de más son condiciones, como en calcular().
                        if (FuncionesEspanol.Agregaciones.Contains(nombre) && args.Count > 1)
                            return new Llamada("CALCULATE", new List<Nodo> { new Llamada(nombre, new List<Nodo> { args[0] }, t.Pos) }.Concat(args.Skip(1)).ToList(), t.Pos);
                        return new Llamada(nombre, args, t.Pos);
                    }
                    if (Actual.Tipo == T.Corchete) return new Col(t.Texto, Sig().Texto, t.Pos);
                    return new Nombre(t.Texto, t.Pos);
                case T.Op when t.Texto == "(":
                    _i++; var e = Expresion(); Esperar(")"); return e;
                default:
                    throw new ErrorModelo(t.Tipo == T.Fin ? "La expresión está incompleta." : $"No se esperaba «{t.Texto}».", t.Pos);
            }
        }
    }

    public static string FormatoNumero(string texto) =>
        double.TryParse(texto, NumberStyles.Float, CultureInfo.InvariantCulture, out var d) && double.IsFinite(d)
            ? texto : throw new ErrorModelo($"Número no válido: {texto}");
}
