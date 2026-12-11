// node tools/tune-sheets/render.cjs <sheet.mei> <out.png>  : Verovio -> SVG -> PNG (to compare a built sheet with the printed page by eye)
const fs = require('fs'), path = require('path'), cp = require('child_process');
const verovio = require(path.resolve(__dirname, '../web/dist/verovio/verovio-toolkit-wasm.js'));
const [mei, out] = process.argv.slice(2);
verovio.module.onRuntimeInitialized = () => {
  const tk = new verovio.toolkit();
  tk.setOptions({pageWidth: 2100, pageHeight: 2970, scale: 55, adjustPageHeight: true, breaks: 'auto', footer: 'none', header: 'none'});
  tk.loadData(fs.readFileSync(mei, 'utf8'));
  const n = tk.getPageCount(); const svgs = [];
  for (let i = 1; i <= n; i++) { const f = out.replace(/\.png$/, '') + '_p' + i + '.svg'; fs.writeFileSync(f, tk.renderToSVG(i)); svgs.push(f); }
  for (const f of svgs) { cp.execSync(`rsvg-convert -b white -o ${f.replace('.svg', '.png')} ${f}`); fs.unlinkSync(f); }
  console.log('pages', n);
};
