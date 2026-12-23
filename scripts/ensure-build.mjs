// "npm start" on a fresh copy builds the app first, so there is one command to remember.
import { existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
if (!existsSync('dist/server.js') || !existsSync('dist/web/index.html')) execSync('npm run build', { stdio: 'inherit' });
