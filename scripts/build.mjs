import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const publicAssetsDir = path.join(rootDir, 'public', 'assets');
const distAssetsDir = path.join(distDir, 'assets');

function copyAssets() {
  // Start clean, so assets removed from public/ stop shipping.
  fs.rmSync(distAssetsDir, { recursive: true, force: true });
  fs.mkdirSync(distAssetsDir, { recursive: true });
  if (fs.existsSync(publicAssetsDir)) {
    for (const file of fs.readdirSync(publicAssetsDir)) {
      fs.copyFileSync(path.join(publicAssetsDir, file), path.join(distAssetsDir, file));
    }
  }
}

function buildHtml() {
  let html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  html = html.replace(
    '</head>',
    '    <link rel="stylesheet" href="./bundle.css" />\n  </head>'
  );
  html = html.replace(
    '<script type="module" src="/src/main.js"></script>',
    '<script type="module" src="./bundle.js"></script>'
  );
  fs.writeFileSync(path.join(distDir, 'index.html'), html, 'utf8');
}

export async function runBuild({ minify = true } = {}) {
  fs.mkdirSync(distDir, { recursive: true });
  copyAssets();
  buildHtml();

  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src', 'main.js')],
    bundle: true,
    format: 'esm',
    minify,
    sourcemap: !minify,
    outfile: path.join(distDir, 'bundle.js'),
    target: ['es2020'],
    logLevel: 'info'
  });

  console.log('[build] Production bundle created in dist/');
}

if (process.argv[1] && process.argv[1].endsWith('build.mjs')) {
  runBuild({ minify: true }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
