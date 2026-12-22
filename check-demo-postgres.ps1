param([ValidateRange(1024,65535)][int]$Port=55441)
$ErrorActionPreference = 'Stop'
$bin = 'C:\Program Files\PostgreSQL\18\bin'
$root = Join-Path $PSScriptRoot '.data-pgcheck'
$pw = Join-Path $PSScriptRoot '.env.pgcheck'
if (!(Test-Path $root) -or !(Test-Path $pw)) { throw 'Initialize the local test cluster with check-postgres.ps1 first' }
$previous = @{}
foreach ($key in @('PGPASSWORD','BMC_DATABASE_URL','BMC_DEMO_DATABASE_CONFIRM','BMC_ORIGIN','ADMIN_EMAIL','ADMIN_PASSWORD','PORT')) {
  $previous[$key] = [Environment]::GetEnvironmentVariable($key)
}
$name = 'demo_test_' + [guid]::NewGuid().ToString('N')
$app = $null
$standalone = Join-Path ([IO.Path]::GetTempPath()) ('biozenta-standalone-' + [guid]::NewGuid().ToString('N'))
$started = $false
$created = $false
try {
  & "$bin\pg_ctl.exe" -D $root -o "-h 127.0.0.1 -p $Port" -l (Join-Path $root 'demo-check.log') -w start
  if ($LASTEXITCODE) { throw 'Test cluster startup failed' }
  $started = $true
  $env:PGPASSWORD = Get-Content $pw
  & "$bin\createdb.exe" -h 127.0.0.1 -p $Port -U bmc_test $name
  if ($LASTEXITCODE) { throw 'Test database creation failed' }
  $created = $true
  $env:BMC_DATABASE_URL = "postgresql://bmc_test:$([uri]::EscapeDataString($env:PGPASSWORD))@127.0.0.1:$Port/$name"
  $env:BMC_DEMO_DATABASE_CONFIRM = 'isolated'
  $env:BMC_ORIGIN = 'https://example.invalid'
  $env:ADMIN_EMAIL = 'admin@example.invalid'
  $env:ADMIN_PASSWORD = [guid]::NewGuid().ToString()
  $env:PORT = '3198'
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'dist') -Destination $standalone -Recurse
  $entry = Join-Path $standalone 'server-entry.js'
  $errorLog = Join-Path $standalone 'startup-error.log'
  $app = Start-Process -FilePath (Get-Command node).Source -ArgumentList ('"' + $entry + '"') -WorkingDirectory $standalone -WindowStyle Hidden -RedirectStandardError $errorLog -PassThru
  $ready = $false
  for ($i=0; $i -lt 120; $i++) {
    if ($app.HasExited) {
      $detail = (Get-Content $errorLog -TotalCount 8) -join ' '
      throw "Demo host exited before readiness: $detail"
    }
    try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3198/ready' -TimeoutSec 1; if ($r.StatusCode -eq 204) { $ready = $true; break } } catch {}
    Start-Sleep -Milliseconds 500
  }
  if (!$ready) { throw 'Demo host readiness timed out' }
  $count = & "$bin\psql.exe" -X -At -h 127.0.0.1 -p $Port -U bmc_test -d $name -v ON_ERROR_STOP=1 -c "select count(*) from contacts where email like '%@example.invalid'"
  if ($LASTEXITCODE -or [int]$count -lt 3) { throw 'Synthetic contact verification failed' }
  $body = @{email=$env:ADMIN_EMAIL;password=$env:ADMIN_PASSWORD} | ConvertTo-Json
  $login = Invoke-WebRequest -UseBasicParsing -Method Post -Uri 'http://127.0.0.1:3198/api/login' -Headers @{Origin=$env:BMC_ORIGIN} -ContentType 'application/json' -Body $body
  if ($login.StatusCode -ne 204 -or !$login.Headers['Set-Cookie']) { throw 'Demo login verification failed' }
  Write-Output 'PostgreSQL demo startup, migrations, synthetic seed and login PASS'
} finally {
  if ($app -and !$app.HasExited) { $app.Kill(); $app.WaitForExit() }
  $resolved = [IO.Path]::GetFullPath($standalone)
  $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
  if ([IO.Path]::GetDirectoryName($resolved) -eq $tempRoot -and
      [IO.Path]::GetFileName($resolved) -match '^biozenta-standalone-[0-9a-f]{32}$' -and
      (Test-Path -LiteralPath $resolved)) {
    Remove-Item -LiteralPath $resolved -Recurse -Force
  }
  if ($created -and $started) { & "$bin\dropdb.exe" -h 127.0.0.1 -p $Port -U bmc_test --if-exists $name }
  if ($started) { & "$bin\pg_ctl.exe" -D $root -w stop }
  foreach ($key in $previous.Keys) { [Environment]::SetEnvironmentVariable($key, $previous[$key]) }
}
