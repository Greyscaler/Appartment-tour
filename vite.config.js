import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages serves project sites from /<repository-name>/.
  base: process.env.GITHUB_ACTIONS ? `/${process.env.GITHUB_REPOSITORY.split('/')[1]}/` : '/',
  define: {
    __APP_COMMIT__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) || 'local'),
  },
});
