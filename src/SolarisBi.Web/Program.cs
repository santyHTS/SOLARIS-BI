using SolarisBi.Aplicacion.Motor;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Aplicacion.Especificacion;
using SolarisBi.Infraestructura.Conectores;
using SolarisBi.Infraestructura.Conexiones;
using SolarisBi.Infraestructura.Motor;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Infraestructura.Especificacion;
using SolarisBi.Infraestructura.Persistencia;
using SolarisBi.Infraestructura.Seguridad;
using SolarisBi.Web.Endpoints;
using SolarisBi.Web.Seguridad;

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddEnvironmentVariables(prefix: "SOLARIS_BI_");

// Carpeta de datos fuera del sitio: base de metadatos y claves de cifrado. Nunca se versiona.
// Por defecto va en el perfil del usuario (C:\Users\<usuario>\SolarisBI-datos), que no sincroniza OneDrive: el Escritorio y Documentos
// suelen estar dentro de OneDrive, y sincronizar la base de datos mientras está abierta la puede bloquear. Se cambia con SOLARIS_BI_Datos__Carpeta.
var perfil = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
var datos = builder.Configuration["Datos:Carpeta"]
    ?? (perfil != "" ? Path.Combine(perfil, "SolarisBI-datos") : Path.Combine(builder.Environment.ContentRootPath, "datos"));
builder.Services.AddDbContext<BiContexto>(o =>
    o.UseSqlite($"Data Source={Path.Combine(datos, "solaris-bi.db")}"));

var clavesAnteriores = ConfiguracionClaves.Preparar(builder, datos, perfil);
Directory.CreateDirectory(datos);
builder.Services.AddSingleton<IAlmacenSecretos>(sp =>
    new AlmacenSecretosDataProtection(sp.GetRequiredService<IDataProtectionProvider>(), clavesAnteriores));
builder.Services.AddSingleton<IHasheadorContrasena, HasheadorPbkdf2>();
builder.Services.AddSingleton<IAnalizadorEspecificacion, AnalizadorMarkdown>();
builder.Services.AddSingleton<IRegistroConectores, RegistroConectores>();
builder.Services.AddSingleton<IDestinosConector, DestinosConector>();
builder.Services.AddSingleton<IResolucionDestinos, ResolucionDestinosDns>();
builder.Services.AddSingleton(sp => new PoliticaDestinos(
    sp.GetRequiredService<IDestinosConector>(), sp.GetRequiredService<IResolucionDestinos>(),
    builder.Configuration.GetSection("Conexiones:ServidoresPermitidos").Get<string[]>() ??
        (builder.Environment.IsDevelopment() ? builder.Configuration.GetSection("Conectores:HostsPermitidos").Get<string[]>() : null) ?? [],
    builder.Configuration.GetSection("Conexiones:DsnPermitidos").Get<string[]>() ?? [],
    builder.Environment.IsProduction()));
var opcionesMotor = new OpcionesMotor();
builder.Configuration.GetSection("Motor").Bind(opcionesMotor);
builder.Services.AddSingleton(opcionesMotor);
builder.Services.AddSingleton<MotorDatos>(sp => new MotorDatos(sp.GetRequiredService<OpcionesMotor>()));
builder.Services.AddSingleton<ActualizadorModelos>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<ActualizadorModelos>());
builder.Services.AddScoped<ServicioModelos>();
builder.Services.AddScoped<IConsultasModelo>(sp => sp.GetRequiredService<ServicioModelos>());
builder.Services.AddScoped<ConsultarModelo>();
builder.Services.AddScoped<IOperacionesModelo, OperacionesModelo>();
builder.Services.AddScoped<ModelosDeEspacio>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<RevisionOrigenesEf>();
builder.Services.AddScoped<IRevisionOrigenes>(sp => sp.GetRequiredService<RevisionOrigenesEf>());
builder.Services.AddScoped<IPropuestasOrigenes>(sp => sp.GetRequiredService<RevisionOrigenesEf>());
builder.Services.AddScoped<IConsultaOrigenes>(sp => sp.GetRequiredService<RevisionOrigenesEf>());
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<IUsuarioActual, UsuarioActualHttp>();
builder.Services.AddScoped<IPermisosEspacios, PermisosEspaciosEf>();
builder.Services.AddScoped<AutorizacionEspacios>();
builder.Services.AddScoped<IRepositorioEspacios, RepositorioEspaciosEf>();
builder.Services.AddScoped<GestionEspacios>();
builder.Services.AddScoped<IAccesosModelo, AccesosModeloEf>();
// Directorio de cuentas para dar acceso: hoy las de SOLARIS BI; se cambia aquí por otro (directorio corporativo, API…).
builder.Services.AddScoped<IDirectorioCuentas, DirectorioCuentasEf>();
builder.Services.AddScoped<GestionAccesosModelo>();
builder.Services.AddScoped<ITableros, TablerosEf>();
builder.Services.AddScoped<GestionTableros>();
builder.Services.AddScoped<IPoliticasFilas, PoliticasFilasEf>();
builder.Services.AddScoped<SeguridadFilas>();
builder.Services.AddScoped<IContextoPropuestaOrigen, ContextoPropuestaHttp>();
builder.Services.AddScoped<ProponerOrigen>();
builder.Services.AddScoped<VigenciaOrigenes>();
builder.Services.AddScoped<IValidadorSqlEquipo, ValidadorSqlEquipo>();
builder.Services.AddScoped<SqlEquipo>();
builder.Services.AddScoped<AjustarLimitesOrigen>();
builder.Services.AddScoped<EstimarOrigen>();

var topeConsultas = new TopeGlobalConsulta(
    builder.Configuration.GetValue("Conexiones:TopeTiempoSegundos", 3600),
    builder.Configuration.GetValue("Conexiones:TopeFilas", 5_000_000),
    builder.Configuration.GetValue("Conexiones:TopeBytes", 1_099_511_627_776L));
if (topeConsultas.Validar() is { } errorTope)
    throw new InvalidOperationException("Revisa el tope global de Conexiones. " + errorTope);
builder.Services.AddSingleton(topeConsultas);
var maximoGlobal = builder.Configuration.GetValue("Conexiones:CargasSimultaneas", 8);
var maximoConexion = builder.Configuration.GetValue("Conexiones:CargasSimultaneasPorConexion", 2);
if (maximoGlobal is < 1 or > 100 || maximoConexion < 1 || maximoConexion > maximoGlobal)
    throw new InvalidOperationException("Revisa los límites de cargas simultáneas de Conexiones.");
builder.Services.AddSingleton<IColaCargasOrigen>(new ColaCargasOrigen(maximoGlobal, maximoConexion));
builder.Services.AddScoped<AprobacionOrigenes>();
builder.Services.AddScoped<SolarisBi.Infraestructura.Informes.ServicioInformes>();
var carpetaLogos = Path.Combine(datos, "logos");
builder.Services.AddScoped(sp => new SolarisBi.Infraestructura.Portal.ServicioPortal(
    sp.GetRequiredService<BiContexto>(), sp.GetRequiredService<MotorDatos>(), carpetaLogos));
var carpetaArchivos = Path.Combine(datos, "archivos");
Directory.CreateDirectory(carpetaArchivos);
var politicaArchivos = new PoliticaArchivos(
    builder.Configuration.GetValue("Archivos:MaximoBytes", 50L * 1024 * 1024),
    builder.Configuration.GetValue("Archivos:CuotaEspacioBytes", 500L * 1024 * 1024));
if (politicaArchivos.MaximoBytes is < 1 or > 200L * 1024 * 1024 || politicaArchivos.CuotaBytes < politicaArchivos.MaximoBytes)
    throw new InvalidOperationException("Revisa el tamaño y la cuota de Archivos.");
builder.Services.AddSingleton(politicaArchivos);
builder.Services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(o => o.MultipartBodyLengthLimit = politicaArchivos.MaximoBytes);
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = politicaArchivos.MaximoBytes + 1_000_000);
if (builder.Configuration.GetValue<bool>("Archivos:UsarAmsi"))
    builder.Services.AddSingleton<IAnalisisArchivos, AnalisisArchivosAmsi>();
else
    builder.Services.AddSingleton<IAnalisisArchivos, AnalisisArchivosDesactivado>();
builder.Services.AddSingleton<IArchivosEspacio>(sp =>
    new ArchivosEspacioDisco(carpetaArchivos, politicaArchivos, sp.GetRequiredService<IAnalisisArchivos>()));
builder.Services.AddScoped<ArchivosDeEspacio>();
// Orígenes de SOLARIS declarados en variables de entorno (SOLARIS_…). Se leen al conectar; no se copian a ningún fichero.
builder.Services.AddSingleton(sp => new OrigenesEntorno(Environment.GetEnvironmentVariable, sp.GetRequiredService<IConfiguration>()));
builder.Services.AddScoped(sp => new ServicioConexiones(
    sp.GetRequiredService<BiContexto>(), sp.GetRequiredService<IAlmacenSecretos>(),
    sp.GetRequiredService<IRegistroConectores>(), sp.GetRequiredService<PoliticaDestinos>(), carpetaArchivos,
    sp.GetRequiredService<OrigenesEntorno>(), sp.GetRequiredService<ProponerOrigen>(), sp.GetRequiredService<VigenciaOrigenes>(), sp.GetRequiredService<SqlEquipo>(), sp.GetRequiredService<TopeGlobalConsulta>(), sp.GetRequiredService<IColaCargasOrigen>()));

builder.Services.AddScoped<IEstimacionesOrigen>(sp => sp.GetRequiredService<ServicioConexiones>());

builder.Services.AddAuthentication("Cookies").AddCookie("Cookies", o =>
{
    o.Cookie.Name = "solaris-bi";
    o.Cookie.HttpOnly = true;
    o.Cookie.SameSite = SameSiteMode.Strict;
    o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
    o.ExpireTimeSpan = TimeSpan.FromHours(8);
    o.SlidingExpiration = true;
    // Sin sesión: 401 (nunca redirige), como en SOLARIS.
    o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = 401; return Task.CompletedTask; };
    o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = 403; return Task.CompletedTask; };
});
builder.Services.AddAuthorization();
builder.Services.Configure<Microsoft.AspNetCore.Http.Json.JsonOptions>(o =>
{
    o.SerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase;
    // Los enumerados viajan como texto («SqlServer»), no como números.
    o.SerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter());
});

var app = builder.Build();
_ = app.Services.GetRequiredService<PoliticaDestinos>();
if (app.Environment.IsProduction()) ConfiguracionClaves.Comprobar(app.Services);

using (var scope = app.Services.CreateScope())
{
    InicioBaseDatos.Preparar(scope.ServiceProvider.GetRequiredService<BiContexto>(), app.Logger);
    // Solo crea las conexiones: no conecta con ningún origen. En el registro van nombres de variables, nunca valores.
    foreach (var o in scope.ServiceProvider.GetRequiredService<ServicioConexiones>().SincronizarOrigenes(
        app.Configuration.GetValue("Conexiones:CompartirEquipoConGeneral", app.Environment.IsDevelopment())))
        app.Logger.LogInformation("Origen del equipo «{Nombre}»: {Estado}", o.Nombre, o.Listo
            ? "listo (variables de entorno)"
            : "faltan " + string.Join(", ", o.Variables.Where(v => !v.Definida).Select(v => v.Nombre)));
}

// Un error no previsto devuelve un mensaje genérico, nunca la traza (ni siquiera en el modo sin inicio de sesión, que corre
// como Development): si la aplicación escucha en la red, otro equipo no debe ver detalles internos. El detalle queda en el registro.
app.UseExceptionHandler(e => e.Run(async ctx =>
{
    // Una petición mal formada (JSON roto, parámetro que no encaja) es un 400, no un fallo del servidor.
    var error = ctx.Features.Get<Microsoft.AspNetCore.Diagnostics.IExceptionHandlerFeature>()?.Error;
    if (error is BadHttpRequestException mala)
    {
        ctx.Response.StatusCode = mala.StatusCode;
        await ctx.Response.WriteAsJsonAsync(new { error = "La petición no es válida." });
        return;
    }
    ctx.Response.StatusCode = StatusCodes.Status500InternalServerError;
    await ctx.Response.WriteAsJsonAsync(new { error = "Error interno de SOLARIS BI. El detalle está en el registro del servidor." });
}));
app.UseMiddleware<CabecerasSeguridad>();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();
app.UseMiddleware<ProteccionCsrf>();

app.MapAuth();
app.MapEspecificaciones();
app.MapTableros();
app.MapConexiones();
app.MapSqlEquipo();
app.MapLimitesOrigen();
app.MapModelos();
app.MapEspacios();
app.MapPortal();
app.MapArchivos(politicaArchivos.MaximoBytes);
app.MapGet("/api/salud", () => Results.Ok(new { estado = "ok" }));
app.MapFallbackToFile("index.html");

app.Run();

public partial class Program { }
