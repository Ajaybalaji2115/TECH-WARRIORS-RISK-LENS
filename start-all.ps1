
param(
    [string]$MysqlUser = $(if ($env:MYSQL_USER) { $env:MYSQL_USER } else { "root" }),
    [string]$MysqlPassword = $(if ($env:MYSQL_PASSWORD) { $env:MYSQL_PASSWORD } else { "" })
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

$MvnCmd = Get-Command mvn -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
if (-not $MvnCmd) {
    $MvnCmd = Get-ChildItem "$env:USERPROFILE\.m2\wrapper\dists" -Recurse -Filter "mvn.cmd" -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty FullName
}
if (-not $MvnCmd) {
    throw "Maven (mvn.cmd) not found. Install Maven or ensure it is in ~/.m2/wrapper/dists."
}

Write-Host "Starting RiskLens FastAPI ML Service on http://localhost:8000 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\ml-service'; python -m uvicorn main:app --host 0.0.0.0 --port 8000"

Write-Host "Starting RiskLens Spring Boot Backend on http://localhost:8080 ..." -ForegroundColor Cyan
$envCmd = "`$env:MYSQL_USER='$MysqlUser'; `$env:MYSQL_PASSWORD='$MysqlPassword';"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "$envCmd cd '$Root\backend'; & '$MvnCmd' spring-boot:run"

Write-Host "Starting RiskLens React Frontend on http://localhost:5173 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\frontend'; npm run dev"

Write-Host "All services launched! Open http://localhost:5173 in your browser." -ForegroundColor Green

