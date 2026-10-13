#!/usr/bin/env node

/**
 * Script: notify-deployment.js
 * Usage:
 *   node backend/scripts/notify-deployment.js --env=staging --status=success
 *   node backend/scripts/notify-deployment.js --env=production --status=success
 *   node backend/scripts/notify-deployment.js --dry-run
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// 1. Load environment variables
function loadEnv() {
  const envPaths = [
    path.join(__dirname, '../.env'),
    path.join(__dirname, '../src/.env'),
    path.join(process.cwd(), 'backend/.env'),
    path.join(process.cwd(), '.env')
  ];

  // First try dotenv if installed
  try {
    const dotenv = require('dotenv');
    for (const p of envPaths) {
      if (fs.existsSync(p)) {
        dotenv.config({ path: p });
      }
    }
    return;
  } catch (err) {
    // Fallback: parse .env manually if dotenv npm module not found
    for (const p of envPaths) {
      if (fs.existsSync(p)) {
        try {
          const content = fs.readFileSync(p, 'utf8');
          content.split('\n').forEach(line => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) return;
            const eqIdx = trimmed.indexOf('=');
            if (eqIdx > 0) {
              const key = trimmed.substring(0, eqIdx).trim();
              let val = trimmed.substring(eqIdx + 1).trim();
              if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                val = val.substring(1, val.length - 1);
              }
              if (!process.env[key]) {
                process.env[key] = val;
              }
            }
          });
        } catch (e) {
          // ignore
        }
      }
    }
  }
}

loadEnv();

// 2. Parse command line arguments
function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    environment: 'production',
    status: 'success',
    dryRun: false,
    extraDetails: ''
  };

  for (const arg of args) {
    if (arg.startsWith('--env=')) {
      options.environment = arg.split('=')[1].trim().toLowerCase();
    } else if (arg.startsWith('--status=')) {
      options.status = arg.split('=')[1].trim().toLowerCase();
    } else if (arg.startsWith('--details=') || arg.startsWith('--message=')) {
      options.extraDetails = arg.split('=')[1].trim();
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    }
  }

  // Auto-detect environment if default
  if (!args.some(a => a.startsWith('--env='))) {
    const currentBranch = getGitBranch();
    if (currentBranch.includes('staging') || (process.env.DATABASE_URL && process.env.DATABASE_URL.includes('staging'))) {
      options.environment = 'staging';
    }
  }

  return options;
}

// 3. Git Helper functions
function execGitSafe(command, fallback = 'N/A') {
  try {
    return execSync(command, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim();
  } catch (err) {
    return fallback;
  }
}

function getGitBranch() {
  const branch = execGitSafe('git rev-parse --abbrev-ref HEAD', '');
  if (branch && branch !== 'HEAD') return branch;
  return process.env.GITHUB_REF_NAME || 'main';
}

function getGitMetadata() {
  const commitHash = execGitSafe('git rev-parse --short HEAD', process.env.GITHUB_SHA ? process.env.GITHUB_SHA.substring(0, 7) : 'Unknown');
  const commitMessage = execGitSafe('git log -1 --pretty=format:%s', 'Alpever update deployed');
  const authorName = execGitSafe('git log -1 --pretty=format:%an', process.env.GITHUB_ACTOR || 'Deployer');
  const authorEmail = execGitSafe('git log -1 --pretty=format:%ae', '');
  const commitDate = execGitSafe('git log -1 --pretty=format:%cd --date=iso', new Date().toISOString());
  const branch = getGitBranch();

  const commitAuthor = authorEmail ? `${authorName} <${authorEmail}>` : authorName;

  return {
    commitHash,
    commitMessage,
    commitAuthor,
    commitDate,
    branch
  };
}

// 4. Main execution
async function main() {
  const options = parseArgs();
  const gitInfo = getGitMetadata();

  console.log(`[Deployment Notifier] Target Environment : ${options.environment}`);
  console.log(`[Deployment Notifier] Deployment Status  : ${options.status}`);
  console.log(`[Deployment Notifier] Latest Commit      : ${gitInfo.commitHash} ("${gitInfo.commitMessage}")`);
  console.log(`[Deployment Notifier] Author             : ${gitInfo.commitAuthor}`);
  console.log(`[Deployment Notifier] Branch             : ${gitInfo.branch}`);

  if (options.dryRun) {
    console.log(`[Deployment Notifier] DRY RUN enabled. Notification was NOT sent.`);
    process.exit(0);
  }

  try {
    const { sendDeploymentNotification, HARDCODED_RECIPIENTS } = require('../src/services/deploymentNotification.service');
    
    console.log(`[Deployment Notifier] Hardcoded recipients: ${HARDCODED_RECIPIENTS.join(', ')}`);

    const result = await sendDeploymentNotification({
      environment: options.environment,
      status: options.status,
      commitHash: gitInfo.commitHash,
      commitMessage: gitInfo.commitMessage,
      commitAuthor: gitInfo.commitAuthor,
      commitDate: gitInfo.commitDate,
      branch: gitInfo.branch,
      extraDetails: options.extraDetails
    });

    if (result && result.success) {
      console.log(`[Deployment Notifier] Notification sent successfully!`);
    } else {
      console.warn(`[Deployment Notifier] Notification result:`, result ? result.error : 'Unknown status');
    }
  } catch (error) {
    console.error(`[Deployment Notifier] Failed to dispatch notification:`, error.message);
  }
}

main().catch(err => {
  console.error('[Deployment Notifier] Unhandled error:', err.message);
  process.exit(0); // Exit with 0 so it never breaks CI/CD deployments
});
