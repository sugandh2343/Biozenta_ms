param([ValidateRange(1024,65535)][int]$Port=55439)
$ErrorActionPreference = 'Stop'
$bin = 'C:\Program Files\PostgreSQL\18\bin'
$root = Join-Path $PSScriptRoot '.data-pgcheck'
$pw = Join-Path $PSScriptRoot '.env.pgcheck'
if (!(Test-Path $root)) {
  [guid]::NewGuid().ToString() | Set-Content -Encoding ascii $pw
  & "$bin\initdb.exe" -D $root -U bmc_test --auth=scram-sha-256 --pwfile=$pw --encoding=UTF8 --locale=C
  if ($LASTEXITCODE) { throw 'initdb failed' }
}
$previous = $env:PGPASSWORD
& "$bin\pg_ctl.exe" -D $root -o "-h 127.0.0.1 -p $Port" -l (Join-Path $root 'check.log') -w start
if ($LASTEXITCODE) { throw 'cluster startup failed' }
try {
  $env:PGPASSWORD = Get-Content $pw
  foreach ($pass in 1,2) {
    & "$bin\psql.exe" -X -h 127.0.0.1 -p $Port -U bmc_test -d postgres -v ON_ERROR_STOP=1 -1 -f schema.sql -f outbox.sql -f pilot.sql -f history.sql -f audience-v2.sql -f workflows.sql -f experiments.sql -f catalog.sql -f departments.sql -f reviews.sql -f forms.sql -f provenance.sql -f blocks.sql -f sequence.sql -f deals.sql -f channels.sql -f insights.sql -f operations.sql -f territories.sql -f versions.sql -f stages.sql -f landing.sql -f business.sql -f graph.sql -f assets.sql
    if ($LASTEXITCODE) { throw 'migration failed' }
  }
  $env:BMC_CHECK_PORT = [string]$Port
  $env:BMC_CHECK_DB = 'pilot_' + [guid]::NewGuid().ToString('N')
  & "$bin\createdb.exe" -h 127.0.0.1 -p $Port -U bmc_test $env:BMC_CHECK_DB
  if ($LASTEXITCODE) { throw 'isolated database creation failed' }
  & .\node_modules\.bin\tsx.cmd pilot.test.ts --native
  if ($LASTEXITCODE) { throw 'native integration test failed' }
} finally {
  $env:PGPASSWORD = $previous
  & "$bin\pg_ctl.exe" -D $root -w stop
}

