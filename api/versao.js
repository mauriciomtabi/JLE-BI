// Versão do BI: impressão digital dos arquivos de tela (HTML, CSS e *_app.js).
// As atualizações automáticas de dados (*_data.js, sw.js) NÃO mudam esta versão,
// então o aviso "Nova versão do BI disponível" só aparece quando o painel em si muda.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let cache = null;

function calcularVersao() {
  if (cache) return cache;
  const raiz = process.cwd();
  const arquivos = fs.readdirSync(raiz)
    .filter(f => f === 'index.html' || f === 'supabase_config.js' || /\.css$/.test(f) || /_app\.js$/.test(f))
    .sort();
  const hash = crypto.createHash('sha1');
  arquivos.forEach(f => {
    try { hash.update(f); hash.update(fs.readFileSync(path.join(raiz, f))); } catch (e) { /* ignora */ }
  });
  cache = { versao: hash.digest('hex').slice(0, 12), arquivos: arquivos.length };
  return cache;
}

module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    res.status(200).send(JSON.stringify(calcularVersao()));
  } catch (e) {
    res.status(500).send(JSON.stringify({ erro: 'sem versao' }));
  }
};
