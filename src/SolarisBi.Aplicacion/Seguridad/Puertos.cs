namespace SolarisBi.Aplicacion.Seguridad;

public interface IAlmacenSecretos
{
    string Cifrar(string textoPlano);
    string Descifrar(string cifrado);
}

public interface IHasheadorContrasena
{
    string Hashear(string contrasena);
    bool Verificar(string contrasena, string hash);
}
