// Grava o commit do build em server/src/buildinfo.ts para o /api/health mostrar a versão no ar.
// Só roda de verdade no CI (Cloudflare Workers Builds ou GitHub); localmente não altera o arquivo versionado.
import { writeFileSync } from 'node:fs';
const sha = process.env.WORKERS_CI_COMMIT_SHA || process.env.GITHUB_SHA || '';
if (!/^[0-9a-f]{7,40}$/i.test(sha)) process.exit(0);
writeFileSync(new URL('../server/src/buildinfo.ts', import.meta.url), `export const BUILD_COMMIT = '${sha.slice(0, 7)}';\n`);
console.log('buildinfo:', sha.slice(0, 7));
