import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';

/**
 * Two things that decide how soon a fan sees something.
 * A browser draws nothing until it has every stylesheet it met on the way, so the styles are asked for after the loading screen
 * instead of before it, and that screen shows at once. And the page asks for all the parts its address needs together, instead of
 * finding out about them one after another.
 */
const loadingScreenFirst: Plugin = {
  name: 'loading-screen-first',
  enforce: 'post',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      if (!bundle) return html;
      const files = (name: string) => {
        const seen = new Set<string>(), add = (f: string) => { const c = bundle[f]; if (c?.type !== 'chunk' || c.isEntry || seen.has(f)) return; seen.add(f); c.imports.forEach(add); };
        Object.values(bundle).forEach((c) => c.type === 'chunk' && c.facadeModuleId?.endsWith(`/src/${name}.tsx`) && add(c.fileName));
        return [...seen];
      };
      const styles = html.match(/<link rel="stylesheet"[^>]*>/g) ?? [];
      for (const s of styles) html = html.replace(s, '');
      const early = `<script>for (const f of location.pathname.startsWith('/m/') ? ${JSON.stringify(files('MatchPage'))} : location.pathname === '/matches' ? ${JSON.stringify(files('Matches'))} : ${JSON.stringify(files('Landing'))}) document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href: '/' + f }));</script>`;
      return html.replace('<div id="root">', `${styles.join('')}<div id="root">`).replace('</head>', `${early}</head>`);
    },
  },
};

export default defineConfig({
  root: 'web',
  plugins: [react(), loadingScreenFirst],
  resolve: { alias: { '@shared': fileURLToPath(new URL('./shared', import.meta.url)) } },
  build: { outDir: '../dist/web', emptyOutDir: true, chunkSizeWarningLimit: 800 },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8080', '/ws': { target: 'ws://localhost:8080', ws: true } } },
});
