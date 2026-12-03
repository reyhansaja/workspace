# ========================================================
# Deploy Frontend Microservice ke Google Cloud Run
# ========================================================
$ErrorActionPreference = "Stop"

$SERVICE_NAME = "infimech-workspace-frontend"
$REGION       = "asia-southeast1"

Write-Host "🚀 Memulai Deployment Frontend Microservice..." -ForegroundColor Cyan

gcloud run deploy $SERVICE_NAME `
    --source . `
    --region $REGION `
    --platform managed `
    --allow-unauthenticated `
    --memory 256Mi `
    --cpu 1 `
    --min-instances 0 `
    --max-instances 3

Write-Host "🎉 Frontend Microservice berhasil di-deploy!" -ForegroundColor Green
