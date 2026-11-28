import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  // Relative asset paths, so the build works at any sub-path
  // (e.g. GitHub Pages at /diagram/) as well as at the root.
  base: './',
  plugins: [svelte()],
});
