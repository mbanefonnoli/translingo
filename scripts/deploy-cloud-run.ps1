<#
  Deploy Translingo to Google Cloud Run.

  Reads the five values from .env.local, stores the four secret ones in
  Secret Manager (they never enter the container image or git), and deploys
  with the flags this app actually requires.

  Usage, from the repo root:
      gcloud auth login
      gcloud config set project YOUR_PROJECT_ID
      .\scripts\deploy-cloud-run.ps1

  Re-run it any time to ship a new version; it adds a new secret version
  rather than failing on secrets that already exist.
#>

[CmdletBinding()]
param(
  [string]$ServiceName = "translingo",
  [string]$Region      = "europe-west1",
  [string]$EnvFile     = ".env.local"
)

$ErrorActionPreference = "Stop"

function Fail($msg) { Write-Host "`n  ERROR: $msg`n" -ForegroundColor Red; exit 1 }
function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }

# --- Preconditions ---------------------------------------------------------

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
  Fail "gcloud is not on PATH. Install the Google Cloud CLI, then open a NEW terminal."
}

if (-not (Test-Path $EnvFile)) { Fail "$EnvFile not found. Run this from the repo root." }

$project = (gcloud config get-value project 2>$null)
if ([string]::IsNullOrWhiteSpace($project) -or $project -eq "(unset)") {
  Fail "No project set. Run: gcloud config set project YOUR_PROJECT_ID"
}
Write-Host "Project : $project"
Write-Host "Service : $ServiceName"
Write-Host "Region  : $Region"

# --- Read .env.local -------------------------------------------------------

$cfg = @{}
foreach ($line in Get-Content $EnvFile) {
  if ($line -match '^\s*([A-Z_]+)\s*=\s*(.*)$') { $cfg[$matches[1]] = $matches[2].Trim() }
}

$required = @("LIVEKIT_URL","LIVEKIT_API_KEY","LIVEKIT_API_SECRET","GEMINI_API_KEY","BROADCAST_PASSWORD")
foreach ($k in $required) {
  if ([string]::IsNullOrWhiteSpace($cfg[$k])) { Fail "$k is empty in $EnvFile." }
}
Write-Host "Config  : all 5 values present"

# BROADCAST_PASSWORD is the only thing standing between the public internet
# and your Gemini quota once this is deployed.
if ($cfg["BROADCAST_PASSWORD"].Length -lt 8) {
  Fail "BROADCAST_PASSWORD is shorter than 8 characters. Set a stronger one before deploying publicly."
}

# --- Enable the APIs this needs -------------------------------------------

Step "Enabling required APIs (no-op if already enabled)"
gcloud services enable `
  run.googleapis.com `
  cloudbuild.googleapis.com `
  secretmanager.googleapis.com `
  artifactregistry.googleapis.com
if ($LASTEXITCODE -ne 0) { Fail "Could not enable APIs. Is billing enabled on '$project'?" }

# --- Secrets ---------------------------------------------------------------
# Secret Manager, not --set-env-vars: env vars are readable by anyone with
# console access to the service, and land in deployment history.

$secretMap = @{
  "gemini-api-key"      = "GEMINI_API_KEY"
  "livekit-api-key"     = "LIVEKIT_API_KEY"
  "livekit-api-secret"  = "LIVEKIT_API_SECRET"
  "broadcast-password"  = "BROADCAST_PASSWORD"
}

Step "Storing secrets"
foreach ($secretName in $secretMap.Keys) {
  $value = $cfg[$secretMap[$secretName]]
  $tmp = [System.IO.Path]::GetTempFileName()
  try {
    # -NoNewline matters: a trailing newline becomes part of the secret and
    # every API call then fails authentication for no visible reason.
    [System.IO.File]::WriteAllText($tmp, $value)

    gcloud secrets describe $secretName --quiet *> $null
    if ($LASTEXITCODE -eq 0) {
      gcloud secrets versions add $secretName --data-file=$tmp --quiet *> $null
      Write-Host "  $secretName (new version)"
    } else {
      gcloud secrets create $secretName --data-file=$tmp --replication-policy=automatic --quiet *> $null
      Write-Host "  $secretName (created)"
    }
    if ($LASTEXITCODE -ne 0) { Fail "Failed writing secret $secretName" }
  } finally {
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
  }
}

# --- Grant the runtime service account access ------------------------------

Step "Granting secret access to the Cloud Run service account"
$projectNumber = (gcloud projects describe $project --format="value(projectNumber)")
$serviceAccount = "$projectNumber-compute@developer.gserviceaccount.com"
Write-Host "  $serviceAccount"

foreach ($secretName in $secretMap.Keys) {
  gcloud secrets add-iam-policy-binding $secretName `
    --member="serviceAccount:$serviceAccount" `
    --role="roles/secretmanager.secretAccessor" `
    --quiet *> $null
}

# --- Deploy ----------------------------------------------------------------
#
#   --max-instances 1   TranslationSessionManager is an in-memory singleton.
#                       A second instance would not see the first's sessions,
#                       and attendees would get "session not found".
#   --no-cpu-throttling CPU stays allocated between WebRTC packets. Without
#                       it the translator bridges stall between requests.
#   --timeout 3600      Sessions are long-lived, not request-shaped.
#   --min-instances 0   Scales to zero, so an idle service costs nothing.

Step "Deploying (first build takes a few minutes)"
gcloud run deploy $ServiceName `
  --source . `
  --region $Region `
  --allow-unauthenticated `
  --min-instances 0 `
  --max-instances 1 `
  --timeout 3600 `
  --no-cpu-throttling `
  --memory 2Gi `
  --cpu 2 `
  --set-env-vars "LIVEKIT_URL=$($cfg['LIVEKIT_URL'])" `
  --set-secrets "GEMINI_API_KEY=gemini-api-key:latest,LIVEKIT_API_KEY=livekit-api-key:latest,LIVEKIT_API_SECRET=livekit-api-secret:latest,BROADCAST_PASSWORD=broadcast-password:latest"

if ($LASTEXITCODE -ne 0) { Fail "Deployment failed. The build log URL above has the detail." }

$url = (gcloud run services describe $ServiceName --region $Region --format="value(status.url)")

Write-Host "`n============================================================" -ForegroundColor Green
Write-Host " Translingo is live:" -ForegroundColor Green
Write-Host "   $url" -ForegroundColor Green
Write-Host "============================================================`n" -ForegroundColor Green
Write-Host "This URL stays up with your laptop closed."
Write-Host "It is HTTPS, so the microphone works without the localhost trick."
Write-Host "`nRedeploy after changes by running this script again.`n"
