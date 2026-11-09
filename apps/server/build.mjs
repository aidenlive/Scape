import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  // Runtime dependencies stay external so they resolve from node_modules.
  packages: 'external',
  // ...except our own workspace source, which is bundled in.
  plugins: [{
    name: 'bundle-core',
    setup(b) {
      b.onResolve({ filter: /^@scape\/core$/ }, () => ({ path: new URL('../../packages/core/src/index.ts', import.meta.url).pathname }));
    },
  }],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
console.log('server built → dist/index.js');
