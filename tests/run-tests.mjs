// Ejecuta los casos de prueba de las Partes 7, 8 y 9 en Node:  node tests/run-tests.mjs
import { runCases } from '../js/tests/cases.js';
import { sha256 } from '../js/core/util.js';
import { createHash } from 'node:crypto';

// Autoverificación del SHA-256 propio contra la implementación de Node.
for (const s of ['', 'abc', 'Control de Acceso · BUAP 2026', 'x'.repeat(1000)]) {
  const ref = createHash('sha256').update(s).digest('hex');
  if (sha256(s) !== ref) { console.error('SHA-256 incorrecto para', JSON.stringify(s)); process.exit(1); }
}

const results = runCases();
let fallos = 0;
for (const r of results) {
  if (!r.paso) fallos++;
  console.log(`${r.paso ? 'OK  ' : 'FALLA'} ${r.id.padEnd(7)} ${(r.caso || '').padEnd(4)} esperado=${r.esperado} | obtenido=${r.obtenido} | ${r.regla || ''} | ${r.motivo || ''}`);
}
console.log(`\n${results.length - fallos}/${results.length} casos correctos`);
if (process.argv.includes('--json')) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync('tests/resultados.json', JSON.stringify(results, null, 2));
}
process.exit(fallos ? 1 : 0);
