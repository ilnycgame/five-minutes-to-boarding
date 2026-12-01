import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { execSync } from 'node:child_process';

// 建置時取得短 commit SHA（僅供追查版本）；工作區有未提交的變更時加上 -dirty，無法取得時留空
function commitSha(): string {
  try {
    const sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const dirty = execSync('git status --porcelain -- src index.html vite.config.ts package.json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    return dirty ? `${sha}-dirty` : sha;
  } catch { return ''; }
}

export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: { target: 'es2018' },
  define: { __FMB_COMMIT__: JSON.stringify(commitSha()) },
});
