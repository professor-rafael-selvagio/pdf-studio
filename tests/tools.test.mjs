import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  sanitizeWinAnsi,
  parsePageRanges,
  splitPdf,
  organizePdf,
  imagesToPdf,
  textMarkdownToPdf,
  addWatermark,
  addPageNumbersAndHeaderFooter,
  signPdf,
  readMetadata,
  updateMetadata,
  cropPdf,
  rebuildPdfFromImages,
} from '../js/pdfTools.js';

const require = createRequire(import.meta.url);
const PDFLib = require('../vendor/pdf-lib.min.js');

// PNG 1x1 pixel válido
const SAMPLE_PNG_1X1 = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  )
);

// JPEG 1x1 pixel válido
const SAMPLE_JPEG_1X1 = Uint8Array.from(
  Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64'
  )
);

async function createSamplePdf(pages) {
  const doc = await PDFLib.PDFDocument.create();
  for (const [width, height] of pages) {
    doc.addPage([width, height]);
  }
  return doc.save();
}

test('sanitizeWinAnsi preserva acentos PT-BR e substitui/remove caracteres fora do WinAnsi', () => {
  const accents = 'áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ';
  assert.equal(sanitizeWinAnsi(accents), accents);

  const input = '• Item 1 → “teste” ‘simples’ — fim… 🚀✨';
  const output = sanitizeWinAnsi(input);
  assert.equal(output, '- Item 1 -> "teste" \'simples\' -- fim... ');

  assert.equal(sanitizeWinAnsi(null), '');
  assert.equal(sanitizeWinAnsi(undefined), '');
});

test('parsePageRanges analisa intervalos válidos e rejeita entradas inválidas', () => {
  assert.deepEqual(parsePageRanges('1-3, 5, 8-10', 10), [0, 1, 2, 4, 7, 8, 9]);
  assert.deepEqual(parsePageRanges('5, 1-2, 2', 5), [0, 1, 4]);

  assert.throws(() => parsePageRanges('', 5), /Informe pelo menos/);
  assert.throws(() => parsePageRanges('1,,3', 5), /Intervalo inválido/);
  assert.throws(() => parsePageRanges('4-2', 5), /Intervalo invertido/);
  assert.throws(() => parsePageRanges('0-2', 5), /fora do limite/);
  assert.throws(() => parsePageRanges('6', 5), /fora do limite/);
  assert.throws(() => parsePageRanges('abc', 5), /Intervalo inválido/);
});

test('splitPdf divide por intervalos (ranges) e por página individual (each)', async () => {
  const pdfBytes = await createSamplePdf([
    [100, 100],
    [200, 200],
    [300, 300],
    [400, 400],
  ]);

  const byRanges = await splitPdf(pdfBytes, { mode: 'ranges', ranges: '2, 4' }, PDFLib);
  assert.equal(byRanges.files.length, 1);
  const rangeDoc = await PDFLib.PDFDocument.load(byRanges.files[0].bytes);
  assert.equal(rangeDoc.getPageCount(), 2);
  assert.deepEqual(
    rangeDoc.getPages().map((p) => p.getSize()),
    [
      { width: 200, height: 200 },
      { width: 400, height: 400 },
    ]
  );

  const byEach = await splitPdf(pdfBytes, { mode: 'each' }, PDFLib);
  assert.equal(byEach.files.length, 4);
  assert.deepEqual(
    byEach.files.map((f) => f.name),
    ['pagina-001.pdf', 'pagina-002.pdf', 'pagina-003.pdf', 'pagina-004.pdf']
  );

  const page3Doc = await PDFLib.PDFDocument.load(byEach.files[2].bytes);
  assert.equal(page3Doc.getPageCount(), 1);
  assert.deepEqual(page3Doc.getPage(0).getSize(), { width: 300, height: 300 });
});

test('organizePdf reordena, remove páginas e aplica rotação acumulada', async () => {
  const pdfBytes = await createSamplePdf([
    [100, 100],
    [200, 200],
    [300, 300],
  ]);

  const resultBytes = await organizePdf(
    pdfBytes,
    [
      { sourceIndex: 2, rotationDelta: 90 },
      { sourceIndex: 0, rotationDelta: 180 },
    ],
    PDFLib
  );

  const outDoc = await PDFLib.PDFDocument.load(resultBytes);
  assert.equal(outDoc.getPageCount(), 2);
  assert.deepEqual(
    outDoc.getPages().map((p) => p.getSize()),
    [
      { width: 300, height: 300 },
      { width: 100, height: 100 },
    ]
  );
  assert.equal(outDoc.getPage(0).getRotation().angle, 90);
  assert.equal(outDoc.getPage(1).getRotation().angle, 180);
});

test('imagesToPdf gera PDF em A4 e modo fit com PNG válido', async () => {
  const a4Bytes = await imagesToPdf(
    [{ bytes: SAMPLE_PNG_1X1, mimeType: 'image/png' }],
    { pageSize: 'a4', orientation: 'portrait', marginMm: 10 },
    PDFLib
  );
  const a4Doc = await PDFLib.PDFDocument.load(a4Bytes);
  assert.equal(a4Doc.getPageCount(), 1);
  const a4Size = a4Doc.getPage(0).getSize();
  assert.ok(Math.abs(a4Size.width - 595.28) < 0.1);
  assert.ok(Math.abs(a4Size.height - 841.89) < 0.1);

  const fitBytes = await imagesToPdf(
    [{ bytes: SAMPLE_PNG_1X1, mimeType: 'image/png' }],
    { pageSize: 'fit', marginMm: 0 },
    PDFLib
  );
  const fitDoc = await PDFLib.PDFDocument.load(fitBytes);
  assert.equal(fitDoc.getPageCount(), 1);
  assert.deepEqual(fitDoc.getPage(0).getSize(), { width: 1, height: 1 });
});

test('textMarkdownToPdf suporta títulos, listas, parágrafos e paginação multi-página', async () => {
  const longParagraph = Array.from({ length: 120 }, (_, i) => `Palavra${i}`).join(' ');
  const markdown = [
    '# Título Principal • PT-BR',
    '## Subtítulo → Seção',
    '- Primeiro item da lista com acentuação: çãõé',
    '* Segundo item com emoji 🚀 que deve ser sanitizado',
    '',
    longParagraph,
    '',
    longParagraph,
    '',
    longParagraph,
  ].join('\n');

  const pdfBytes = await textMarkdownToPdf(
    markdown,
    { title: 'Documento Teste', fontSize: 12 },
    PDFLib
  );

  const doc = await PDFLib.PDFDocument.load(pdfBytes);
  assert.ok(doc.getPageCount() >= 2, 'Deve paginar automaticamente para múltiplas páginas');
  assert.equal(doc.getTitle(), 'Documento Teste');
  const firstPageSize = doc.getPage(0).getSize();
  assert.ok(Math.abs(firstPageSize.width - 595.28) < 0.1);
  assert.ok(Math.abs(firstPageSize.height - 841.89) < 0.1);
});

test('addWatermark aplica marca d água em todas as páginas', async () => {
  const pdfBytes = await createSamplePdf([
    [595, 842],
    [595, 842],
  ]);

  const watermarkedBytes = await addWatermark(
    pdfBytes,
    { text: 'CONFIDENCIAL • 2026', fontSize: 40, opacity: 0.3, angle: 45, colorHex: '#FF0000' },
    PDFLib
  );

  const doc = await PDFLib.PDFDocument.load(watermarkedBytes);
  assert.equal(doc.getPageCount(), 2);
  assert.ok(watermarkedBytes.byteLength > pdfBytes.byteLength);
});

test('addPageNumbersAndHeaderFooter adiciona numeração, cabeçalho e rodapé', async () => {
  const pdfBytes = await createSamplePdf([
    [595, 842],
    [595, 842],
  ]);

  const numberedBytes = await addPageNumbersAndHeaderFooter(
    pdfBytes,
    {
      showPageNumbers: true,
      format: 'pt',
      position: 'bottom-right',
      headerText: 'Relatório Mensal',
      footerText: 'Uso interno',
    },
    PDFLib
  );

  const doc = await PDFLib.PDFDocument.load(numberedBytes);
  assert.equal(doc.getPageCount(), 2);
  assert.ok(numberedBytes.byteLength > pdfBytes.byteLength);
});

test('signPdf incorpora assinatura PNG mantendo proporção', async () => {
  const pdfBytes = await createSamplePdf([
    [595, 842],
    [595, 842],
  ]);

  const signedBytes = await signPdf(
    pdfBytes,
    {
      signaturePngBytes: SAMPLE_PNG_1X1,
      pageNumber: 'all',
      position: 'bottom-right',
      widthPt: 120,
    },
    PDFLib
  );

  const doc = await PDFLib.PDFDocument.load(signedBytes);
  assert.equal(doc.getPageCount(), 2);
  assert.ok(signedBytes.byteLength > pdfBytes.byteLength);
});

test('readMetadata e updateMetadata leem, atualizam e limpam campos', async () => {
  const pdfBytes = await createSamplePdf([[200, 200]]);

  const updatedBytes = await updateMetadata(
    pdfBytes,
    {
      title: 'Manual Técnico',
      author: 'Rafael Selvagio',
      subject: 'Ferramentas PDF',
      keywords: 'pdf, local, privacidade',
      creator: 'Juntar PDF',
    },
    PDFLib
  );

  const meta = await readMetadata(updatedBytes, PDFLib);
  assert.equal(meta.title, 'Manual Técnico');
  assert.equal(meta.author, 'Rafael Selvagio');
  assert.equal(meta.subject, 'Ferramentas PDF');
  assert.equal(meta.keywords, 'pdf local privacidade');
  assert.equal(meta.creator, 'Juntar PDF');

  const clearedBytes = await updateMetadata(
    updatedBytes,
    { title: '', author: '', keywords: '' },
    PDFLib
  );
  const clearedMeta = await readMetadata(clearedBytes, PDFLib);
  assert.equal(clearedMeta.title, '');
  assert.equal(clearedMeta.author, '');
  assert.equal(clearedMeta.keywords, '');
});

test('cropPdf ajusta CropBox e MediaBox em mm e valida limites', async () => {
  const pdfBytes = await createSamplePdf([
    [500, 700],
    [500, 700],
  ]);

  const croppedBytes = await cropPdf(
    pdfBytes,
    { topMm: 10, rightMm: 10, bottomMm: 10, leftMm: 10, ranges: '1' },
    PDFLib
  );

  const doc = await PDFLib.PDFDocument.load(croppedBytes);
  const expectedDeltaPt = 10 * (72 / 25.4);
  const page0Size = doc.getPage(0).getSize();
  const page1Size = doc.getPage(1).getSize();

  assert.ok(Math.abs(page0Size.width - (500 - expectedDeltaPt * 2)) < 0.1);
  assert.ok(Math.abs(page0Size.height - (700 - expectedDeltaPt * 2)) < 0.1);
  assert.deepEqual(page1Size, { width: 500, height: 700 });

  await assert.rejects(
    () => cropPdf(pdfBytes, { leftMm: 150, rightMm: 150 }, PDFLib),
    /grandes demais/
  );
});

test('rebuildPdfFromImages cria PDF com dimensões exatas a partir de JPEGs', async () => {
  const rebuiltBytes = await rebuildPdfFromImages(
    [
      { bytes: SAMPLE_JPEG_1X1, widthPt: 300, heightPt: 400 },
      { bytes: SAMPLE_JPEG_1X1, widthPt: 500, heightPt: 250 },
    ],
    PDFLib
  );

  const doc = await PDFLib.PDFDocument.load(rebuiltBytes);
  assert.equal(doc.getPageCount(), 2);
  assert.deepEqual(
    doc.getPages().map((p) => p.getSize()),
    [
      { width: 300, height: 400 },
      { width: 500, height: 250 },
    ]
  );

  await assert.rejects(() => rebuildPdfFromImages([], PDFLib), /Nenhuma página/);
  await assert.rejects(
    () => rebuildPdfFromImages([{ bytes: SAMPLE_JPEG_1X1, widthPt: 0, heightPt: 100 }], PDFLib),
    /Dimensões de página inválidas/
  );
});
