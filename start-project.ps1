param(
    [switch]$RebuildApi
)

$ErrorActionPreference = 'Stop'

$appRoot = $PSScriptRoot
$apiRoot = Join-Path (Split-Path -Parent (Split-Path -Parent $appRoot)) 'API-TUSSAM'
$composeFile = Join-Path $apiRoot 'docker-compose.yml'
$envFile = Join-Path $apiRoot '.env'
$serverFile = Join-Path $appRoot 'server.js'

if (!(Test-Path $composeFile)) {
    throw "No se encontró el backend API-TUSSAM en: $apiRoot"
}

$docker = Get-Command docker.exe -ErrorAction SilentlyContinue
if (!$docker) {
    throw 'Docker no está instalado o no está disponible en PATH.'
}

$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (!$node) {
    throw 'Node.js no está instalado o no está disponible en PATH.'
}

if (!(Test-Path $envFile)) {
    $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $bytes = New-Object byte[] 32
    try {
        $random.GetBytes($bytes)
    }
    finally {
        $random.Dispose()
    }
    $key = ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
    [System.IO.File]::WriteAllText(
        $envFile,
        "SYNC_API_KEY=$key`n",
        (New-Object System.Text.UTF8Encoding($false))
    )
}

$envContent = [System.IO.File]::ReadAllText($envFile)
if ($envContent -notmatch '(?m)^SYNC_API_KEY=[A-Za-z0-9_-]{32,}\s*$') {
    throw "El archivo .env del backend no contiene una SYNC_API_KEY válida: $envFile"
}

Push-Location $apiRoot
try {
    $composeArgs = @('compose', 'up', '-d')
    if ($RebuildApi) {
        $composeArgs += '--build'
    }
    & $docker.Source @composeArgs
    if ($LASTEXITCODE -ne 0) {
        throw "docker compose terminó con código $LASTEXITCODE."
    }
}
finally {
    Pop-Location
}

$apiReady = $false
$lastHealthError = 'La API todavía no responde.'
for ($attempt = 0; $attempt -lt 30; $attempt++) {
    try {
        $health = Invoke-RestMethod -Uri 'http://localhost:8081/health' -TimeoutSec 4
        if ($health.status -eq 'ok') {
            $apiReady = $true
            break
        }
        $lastHealthError = "La API reporta estado '$($health.status)'."
    }
    catch {
        $lastHealthError = $_.Exception.Message
    }
    Start-Sleep -Seconds 2
}

if (!$apiReady) {
    throw "La API no quedó lista en http://localhost:8081/health. $lastHealthError"
}

Write-Host "API lista: $($health.paradas_en_db) paradas en http://localhost:8081"

$listener = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue
if ($listener) {
    $existingApp = $false
    $proxyReady = $false
    try {
        $page = Invoke-WebRequest -Uri 'http://localhost:5173/' -UseBasicParsing -TimeoutSec 3
        $existingApp = $page.Content.Contains('<title>TUSSAM Sevilla')
    }
    catch {
        $existingApp = $false
    }

    if ($existingApp) {
        try {
            $null = Invoke-WebRequest -Uri 'http://localhost:5173/proxy/buses/%21' -UseBasicParsing -TimeoutSec 3
        }
        catch {
            if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 400) {
                $proxyReady = $true
            }
        }
    }

    if ($existingApp -and $proxyReady) {
        Write-Host 'La app y su proxy ya están activos en http://localhost:5173'
        return
    }

    throw 'El puerto 5173 está ocupado por otro servidor. Detén ese proceso y vuelve a ejecutar este script.'
}

Write-Host 'Iniciando la app y el proxy local de posiciones. Pulsa Ctrl+C para detener el servidor web.'
& $node.Source $serverFile
if ($LASTEXITCODE -ne 0) {
    throw "El servidor web terminó con código $LASTEXITCODE."
}
