#!/bin/bash

# ==============================================================================
# Production Deployment Script for Alpever 
# ==============================================================================
# This script runs directly on the AWS EC2 instances.
# It can deploy either the Web/API tier, the Worker tier, or both (single instance).
#
# Usage:
#   ./deploy.sh web      # Deploys Backend API, runs migrations, builds and copies frontend
#   ./deploy.sh worker   # Deploys Backend SQS Queue Worker process
#   ./deploy.sh all      # Deploys everything (default)
# ==============================================================================

# Exit immediately if any command exits with a non-zero status
set -e

# Determine the directory where this script is located dynamically
PROJECT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
BACKEND_PM2_NAME="alpever-api"
WORKER_PM2_NAME="alpever-worker"

# Parse and validate the role parameter
ROLE=${1:-all}
if [ "$ROLE" != "web" ] && [ "$ROLE" != "worker" ] && [ "$ROLE" != "all" ]; then
  echo "❌ Error: Invalid role '$ROLE' specified."
  echo "Usage: $0 [web|worker|all]"
  exit 1
fi

echo "========================================="
echo "🚀 Starting Production Deployment on EC2"
echo "👉 Target Role: $ROLE"
echo "========================================="

# Navigate to project root directory
cd "$PROJECT_DIR"

# Safety Guard: Ensure production script is not executed against staging environment
if [ -f backend/.env ]; then
  if grep -q "alpever_staging" backend/.env; then
    echo "❌ SAFETY ERROR: Production script detected staging database reference in backend/.env!"
    exit 1
  fi
fi

# 1. Pull latest code from repository
echo -e "\n📥 Step 1: Pulling latest changes from git..."
git reset --hard HEAD
git pull origin main

# 2. Build and Deploy Backend dependencies
echo -e "\n🔧 Step 2: Setting up Backend dependencies..."
cd backend
npm install --omit=dev --prefer-offline --no-audit
npx prisma generate
npx prisma migrate deploy

cd "$PROJECT_DIR"



# 3. Build Frontend (Web/All roles only)
if [ "$ROLE" = "web" ] || [ "$ROLE" = "all" ]; then
  echo -e "\n🎨 Step 3: Compiling Frontend Vite Assets..."
  echo "  Deleting backend/public folder for clean build..."
  rm -rf backend/public
  cd frontend
  npm install --prefer-offline --no-audit
  NODE_OPTIONS="--max-old-space-size=768" npm run build
  cd "$PROJECT_DIR"
fi

# 4. Restart Process Managers in PM2
echo -e "\n🔄 Step 4: Restarting PM2 Node.js processes..."

# Restart Web API (Web/All roles only)
if [ "$ROLE" = "web" ] || [ "$ROLE" = "all" ]; then
  cd backend
  if pm2 describe "$BACKEND_PM2_NAME" > /dev/null 2>&1; then
    echo "  Restarting PM2 API Server..."
    pm2 restart "$BACKEND_PM2_NAME" --update-env
  else
    echo "  Starting PM2 API Server..."
    pm2 start src/server.js --name "$BACKEND_PM2_NAME" --time
  fi
  cd "$PROJECT_DIR"
fi

# Restart Queue Worker (Worker/All roles only)
if [ "$ROLE" = "worker" ] || [ "$ROLE" = "all" ]; then
  cd backend
  if pm2 describe "$WORKER_PM2_NAME" > /dev/null 2>&1; then
    echo "  Restarting PM2 Queue Worker..."
    pm2 restart "$WORKER_PM2_NAME" --update-env
  else
    echo "  Starting PM2 Queue Worker..."
    pm2 start src/worker.js --name "$WORKER_PM2_NAME" --time
  fi
  cd "$PROJECT_DIR"
fi

echo -e "\n========================================="
echo "✅ Production Deployment Completed Successfully!"
echo "========================================="
pm2 status

# 5. Send Deployment Notification Email via Resend
echo -e "\n📧 Step 5: Sending Production Deployment Notification Email via Resend..."
node backend/scripts/notify-deployment.js --env=production --status=success || echo "⚠️ Warning: Failed to send deployment email notification"

