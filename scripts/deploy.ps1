<#
Deploys the reviewed API commit to Render (Free) and this UI to Firebase Hosting (Spark).
Default is a DRY RUN: it checks everything and changes nothing. Add -Execute to publish.

Run it in a FRESH process, so deploy credentials never reach a shell that runs the local stack:
  powershell -NoProfile -File scripts\deploy.ps1 -ApiCommit <40-char sha>
  powershell -NoProfile -File scripts\deploy.ps1 -ApiCommit <40-char sha> -Execute

Use -Execute only after the owner has said "deploy" in chat for this release.
Secrets come from C:\tools\guild-burapa\deploy.env through load-deploy-env.ps1.
This script never prints a secret value.
#>
param(
  [Parameter(Mandatory = $true)][ValidatePattern('^[0-9a-f]{40}$')][string]$ApiCommit,
  [string]$ApiRepo = 'F:\guild\guild-burapa-API',
  [switch]$Execute,
  [switch]$SkipApi,
  [switch]$SkipUi
)
$ErrorActionPreference = 'Stop'
$uiRoot = Split-Path -Parent $PSScriptRoot
function Stop-Deploy([string]$message) { Write-Output "STOP: $message"; exit 1 }
function Step([string]$message) { Write-Output "== $message" }

Step 'Load deploy env (names and SET/EMPTY only)'
if (-not (Test-Path -LiteralPath 'C:\tools\guild-burapa\deploy.env')) { Stop-Deploy 'C:\tools\guild-burapa\deploy.env is missing. Ask the owner to create it from firebase\deploy.env.example.' }
. 'C:\tools\guild-burapa\load-deploy-env.ps1'

foreach ($n in 'FIREBASE_PROJECT', 'RENDER_SERVICE_ID', 'API_BASE_URL', 'HOSTING_URL') {
  if (-not [System.Environment]::GetEnvironmentVariable($n, 'Process')) { Stop-Deploy "$n is EMPTY in deploy.env." }
}
if (-not $SkipApi -and -not $env:RENDER_API_KEY) { Stop-Deploy 'RENDER_API_KEY is EMPTY. Ask the owner to fill it in deploy.env. Do not look for it anywhere else.' }
if (-not $SkipUi) {
  if (-not $env:GOOGLE_APPLICATION_CREDENTIALS) { Stop-Deploy 'GOOGLE_APPLICATION_CREDENTIALS is EMPTY. Ask the owner to fill in the deployer key path in deploy.env.' }
  if (-not (Test-Path -LiteralPath $env:GOOGLE_APPLICATION_CREDENTIALS)) { Stop-Deploy 'GOOGLE_APPLICATION_CREDENTIALS points to a file that does not exist.' }
}
if ($env:FIRESTORE_EMULATOR_HOST -or $env:FIREBASE_AUTH_EMULATOR_HOST) { Stop-Deploy 'Emulator variables are set in this process. Start a fresh process with powershell -NoProfile.' }

Step 'Check Git state'
Set-Location -LiteralPath $uiRoot
$uiBranch = (git rev-parse --abbrev-ref HEAD).Trim()
$uiSha = (git rev-parse HEAD).Trim()
if (git status --porcelain) { Stop-Deploy 'UI working tree is not clean. Commit or stash first.' }
git fetch origin --quiet
if (-not (git branch -r --contains $uiSha)) { Stop-Deploy "UI commit $uiSha is not pushed to origin." }
Write-Output "UI branch=$uiBranch commit=$uiSha"
if (-not $SkipApi) {
  git -C $ApiRepo fetch origin main --quiet
  git -C $ApiRepo merge-base --is-ancestor $ApiCommit origin/main
  if ($LASTEXITCODE -ne 0) { Stop-Deploy "API commit $ApiCommit is not on origin/main. Push it first; Render builds from GitHub." }
  Write-Output "API commit=$ApiCommit is on origin/main"
}

if (-not $SkipUi) {
  Step 'UI gates: npm test and production build'
  npm.cmd test
  if ($LASTEXITCODE -ne 0) { Stop-Deploy 'npm test failed.' }
  npm.cmd run build
  if ($LASTEXITCODE -ne 0) { Stop-Deploy 'npm run build failed.' }
  $dist = Join-Path $uiRoot 'dist\guild-seed-finder\browser'
  $bad = Select-String -Path (Join-Path $dist '*.js') -Pattern '127\.0\.0\.1|:8082|:9098' -List
  if ($bad) { Stop-Deploy 'Production bundle contains a local address (127.0.0.1, 8082 or 9098). Do not publish.' }
  $good = Select-String -Path (Join-Path $dist '*.js') -Pattern 'guild-burapa-api\.onrender\.com' -List
  if (-not $good) { Stop-Deploy 'Production bundle does not contain the production API URL.' }
  Write-Output 'Bundle has the production API URL and no local address.'
}

if (-not $Execute) {
  Write-Output 'DRY RUN OK. Nothing was published. Re-run with -Execute after the owner says deploy.'
  exit 0
}

if (-not $SkipApi) {
  Step 'Render: deploy the specific API commit'
  $headers = @{ Authorization = "Bearer $env:RENDER_API_KEY" }
  $base = "https://api.render.com/v1/services/$($env:RENDER_SERVICE_ID)/deploys"
  $created = Invoke-RestMethod -Method Post -Uri $base -Headers $headers -ContentType 'application/json' -Body (@{ commitId = $ApiCommit } | ConvertTo-Json)
  $deployId = $created.id
  Write-Output "Render deploy id=$deployId"
  $final = $null
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Seconds 15
    $d = Invoke-RestMethod -Method Get -Uri "$base/$deployId" -Headers $headers
    Write-Output "Render deploy status=$($d.status)"
    if ($d.status -eq 'live') { $final = 'live'; break }
    if ($d.status -match 'fail|cancel|deactivat') { Stop-Deploy "Render deploy ended with status $($d.status). Read the Render Events page; do not retry in a loop." }
  }
  if ($final -ne 'live') { Stop-Deploy 'Render deploy was not live after 10 minutes. Check the Render Events page; the status names were not confirmed from the API reference.' }
  $ready = $false
  for ($i = 0; $i -lt 12; $i++) {
    $code = curl.exe --silent --max-time 30 -o NUL -w '%{http_code}' "$($env:API_BASE_URL)/api/v1/health/ready"
    Write-Output "readiness=$code"
    if ($code -eq '200') { $ready = $true; break }
    Start-Sleep -Seconds 15
  }
  if (-not $ready) { Stop-Deploy 'Readiness did not reach 200 (a cold Free instance can take about 100 seconds). Check logs; do not publish the UI.' }
  $me = curl.exe --silent --max-time 30 -o NUL -w '%{http_code}' "$($env:API_BASE_URL)/api/v1/auth/me"
  if ($me -ne '401') { Stop-Deploy "Unauthenticated /auth/me returned $me, expected 401." }
  Write-Output 'API is live: readiness 200, unauthenticated profile 401. Confirm the deployed commit on the Render Events page; probes cannot show the revision.'
}

if (-not $SkipUi) {
  Step 'Firebase Hosting: publish the UI'
  npx.cmd --yes firebase-tools deploy --only hosting --project $env:FIREBASE_PROJECT --non-interactive --message "UI $uiSha"
  if ($LASTEXITCODE -ne 0) { Stop-Deploy 'firebase deploy failed. Read its message. If it names a missing permission, tell the owner; never widen the Render runtime service account.' }
  $dist = Join-Path $uiRoot 'dist\guild-seed-finder\browser'
  $localMain = Get-ChildItem -Path $dist -Filter 'main-*.js' | Select-Object -First 1
  $liveHtml = (Invoke-WebRequest -UseBasicParsing -Uri "$($env:HOSTING_URL)/").Content
  $liveMatch = [regex]::Match($liveHtml, 'main-[A-Za-z0-9]+\.js')
  if (-not $liveMatch.Success) { Stop-Deploy 'Could not find the main bundle name in the live HTML.' }
  $liveName = $liveMatch.Value
  Write-Output "live main=$liveName local main=$($localMain.Name)"
  if ($liveName -ne $localMain.Name) { Stop-Deploy 'Live main bundle name differs from the local build. The CDN may be stale; wait a minute and compare again.' }
  $tmp = Join-Path ([System.IO.Path]::GetTempPath()) $liveName
  Invoke-WebRequest -UseBasicParsing -Uri "$($env:HOSTING_URL)/$liveName" -OutFile $tmp
  $same = (Get-FileHash -Algorithm SHA256 -LiteralPath $tmp).Hash -eq (Get-FileHash -Algorithm SHA256 -LiteralPath $localMain.FullName).Hash
  Remove-Item -LiteralPath $tmp -Force
  if (-not $same) { Stop-Deploy 'Live main bundle SHA-256 differs from the local build.' }
  $adminCode = curl.exe --silent --max-time 30 -o NUL -w '%{http_code}' "$($env:HOSTING_URL)/admin"
  Write-Output "live bundle matches local build; /admin returns $adminCode (the SPA fallback; the sign-in redirect happens in the browser)."
}

Write-Output 'DEPLOY DONE. Record the date, commits, bundle names, and rollback release in the local deployment log.'
