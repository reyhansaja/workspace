# ========================================================
# Deploy Backend API Microservice ke Google Cloud Run
# ========================================================
$ErrorActionPreference = "Stop"

$SERVICE_NAME = "infimech-workspace-api"
$REGION       = "asia-southeast1"
$DATABASE_URL = "mysql://u533684840_erpinf:Infimech.web123@srv2092.hstgr.io:3306/u533684840_erpinfimech"
$JWT_SECRET   = "infimech_erp_secret_2026_xK9mP"

Write-Host "🚀 Memulai Deployment Backend API Microservice..." -ForegroundColor Cyan

gcloud run deploy $SERVICE_NAME `
    --source . `
    --region $REGION `
    --platform managed `
    --allow-unauthenticated `
    --set-env-vars DATABASE_URL="$DATABASE_URL",JWT_SECRET="$JWT_SECRET",PORT="8080" `
    --memory 512Mi `
    --cpu 1 `
    --min-instances 0 `
    --max-instances 5

Write-Host "🎉 Backend API Microservice berhasil di-deploy!" -ForegroundColor Green
