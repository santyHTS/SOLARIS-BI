# Variables de entorno de SOLARIS BI (prefijo SOLARIS_BI_, "__" en lugar de ":").
# Copia este fichero, ajusta los valores y ejecútalo en PowerShell. Nunca guardes contraseñas en el repositorio.
[Environment]::SetEnvironmentVariable("SOLARIS_BI_Datos__Carpeta", "C:\SolarisBI\datos", "User")
# ASPNETCORE_ENVIRONMENT=Production en servidores: en Development los errores muestran cabeceras y cookies.
# Las conexiones de SOLARIS (SQL Server y BigQuery) salen de las variables SOLARIS_… : ver docs/conectores.md. No las escribas aquí.
# Solo si un SQL Server usa un certificado propio y TI no puede poner uno válido (se deja de comprobar quién es el servidor):
# [Environment]::SetEnvironmentVariable("SOLARIS_BI_Origenes__accesos__ConfiarCertificado", "true", "User")
