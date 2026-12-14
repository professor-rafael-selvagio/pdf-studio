import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  inspectPdf,
  mergePdfs,
  reorderItems,
  sanitizeOutputFilename,
} from '../js/pdfMerger.js';

const require = createRequire(import.meta.url);
const PDFLib = require('../vendor/pdf-lib.min.js');

async function createSamplePdf(pages) {
  const doc = await PDFLib.PDFDocument.create();
  for (const [width, height] of pages) {
    doc.addPage([width, height]);
  }
  return doc.save();
}

test('inspectPdf retorna contagem de páginas e trata arquivo inválido', async () => {
  const validBytes = await createSamplePdf([
    [200, 200],
    [200, 200],
  ]);

  const ok = await inspectPdf(validBytes, PDFLib);
  assert.equal(ok.pageCount, 2);
  assert.equal(ok.encrypted, false);
  assert.equal(ok.error, null);

  const corrupted = await inspectPdf(new Uint8Array([1, 2, 3, 4, 5]), PDFLib);
  assert.equal(corrupted.pageCount, 0);
  assert.equal(corrupted.encrypted, false);
  assert.ok(corrupted.error);

  const empty = await inspectPdf(new Uint8Array(0), PDFLib);
  assert.equal(empty.pageCount, 0);
  assert.ok(empty.error);
});

test('reorderItems move elementos para cima, para baixo e ignora limites inválidos', () => {
  const original = ['A', 'B', 'C'];

  assert.deepEqual(reorderItems(original, 2, 0), ['C', 'A', 'B']);
  assert.deepEqual(reorderItems(original, 0, 2), ['B', 'C', 'A']);
  assert.deepEqual(reorderItems(original, 1, 0), ['B', 'A', 'C']);

  // Não muta o array original
  assert.deepEqual(original, ['A', 'B', 'C']);

  // Índices inválidos retornam cópia inalterada
  assert.deepEqual(reorderItems(original, -1, 1), ['A', 'B', 'C']);
  assert.deepEqual(reorderItems(original, 0, 10), ['A', 'B', 'C']);
  assert.deepEqual(reorderItems(original, 1, 1), ['A', 'B', 'C']);
});

test('mergePdfs une PDFs na ordem exata fornecida e preserva ordem após reordenação', async () => {
  const pdfA = { name: 'a.pdf', bytes: await createSamplePdf([[200, 200]]) };
  const pdfB = {
    name: 'b.pdf',
    bytes: await createSamplePdf([
      [300, 300],
      [300, 300],
    ]),
  };
  const pdfC = { name: 'c.pdf', bytes: await createSamplePdf([[400, 400]]) };

  // Ordem [A, B, C]
  const mergedABCBytes = await mergePdfs([pdfA, pdfB, pdfC], PDFLib);
  const mergedABC = await PDFLib.PDFDocument.load(mergedABCBytes);
  assert.equal(mergedABC.getPageCount(), 4);

  const dimsABC = mergedABC.getPages().map((page) => page.getSize());
  assert.deepEqual(dimsABC, [
    { width: 200, height: 200 },
    { width: 300, height: 300 },
    { width: 300, height: 300 },
    { width: 400, height: 400 },
  ]);

  // Ordem reordenada [C, A, B]
  const reordered = reorderItems([pdfA, pdfB, pdfC], 2, 0);
  const mergedCABBytes = await mergePdfs(reordered, PDFLib);
  const mergedCAB = await PDFLib.PDFDocument.load(mergedCABBytes);
  assert.equal(mergedCAB.getPageCount(), 4);

  const dimsCAB = mergedCAB.getPages().map((page) => page.getSize());
  assert.deepEqual(dimsCAB, [
    { width: 400, height: 400 },
    { width: 200, height: 200 },
    { width: 300, height: 300 },
    { width: 300, height: 300 },
  ]);
});

test('sanitizeOutputFilename garante extensão .pdf e remove caracteres inválidos', () => {
  assert.equal(sanitizeOutputFilename(''), 'pdfs-unidos.pdf');
  assert.equal(sanitizeOutputFilename('   '), 'pdfs-unidos.pdf');
  assert.equal(sanitizeOutputFilename('relatorio'), 'relatorio.pdf');
  assert.equal(sanitizeOutputFilename('relatorio.PDF'), 'relatorio.pdf');
  assert.equal(sanitizeOutputFilename('doc:final*2026?.pdf'), 'doc final 2026 .pdf'.replace(' .pdf', '.pdf'));
  assert.equal(sanitizeOutputFilename('...'), 'pdfs-unidos.pdf');
});
