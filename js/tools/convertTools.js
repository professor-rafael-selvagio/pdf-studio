import {
  formatBytes,
  pluralize,
  setStatus,
  triggerDownload,
  triggerZipDownload,
  fileToUint8Array,
  prepareImageForPdf,
  openPreview,
  renderPdfPagesToImages,
  extractPdfText,
} from '../uiHelpers.js';
import {
  imagesToPdf,
  textMarkdownToPdf,
  rebuildPdfFromImages,
} from '../pdfTools.js';
import { inspectPdf } from '../pdfMerger.js';

function stripExtension(filename, fallback = 'documento') {
  const clean = String(filename || '').replace(/\.[^.]+$/, '').trim();
  return clean || fallback;
}

function wireDropzone(dropzone, input, onFiles) {
  dropzone.addEventListener('click', (event) => {
    if (event.target !== input) {
      input.click();
    }
  });

  dropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      input.click();
    }
  });

  dropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropzone.classList.add('is-drag-over');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('is-drag-over');
  });

  dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropzone.classList.remove('is-drag-over');
    const files = Array.from(event.dataTransfer?.files || []);
    if (files.length > 0) {
      onFiles(files);
    }
  });

  input.addEventListener('change', () => {
    const files = Array.from(input.files || []);
    input.value = '';
    if (files.length > 0) {
      onFiles(files);
    }
  });
}

function renderPdfChip(chipEl, state, onClear) {
  chipEl.innerHTML = '';
  if (!state.bytes) {
    chipEl.hidden = true;
    return;
  }

  chipEl.hidden = false;

  const info = document.createElement('div');
  info.className = 'file-info';

  const nameEl = document.createElement('p');
  nameEl.className = 'file-name';
  nameEl.textContent = state.name;
  nameEl.title = state.name;

  const metaEl = document.createElement('p');
  metaEl.className = 'file-meta';
  metaEl.textContent = `${pluralize(state.pageCount, 'página', 'páginas')} • ${formatBytes(state.bytes.byteLength)}`;

  info.append(nameEl, metaEl);

  const actions = document.createElement('div');
  actions.className = 'item-actions';

  const previewBtn = document.createElement('button');
  previewBtn.type = 'button';
  previewBtn.className = 'btn btn-ghost';
  previewBtn.textContent = 'Visualizar';
  previewBtn.addEventListener('click', () => {
    openPreview(
      state.bytes,
      state.name,
      `${pluralize(state.pageCount, 'página', 'páginas')} • ${formatBytes(state.bytes.byteLength)}`
    );
  });

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'btn btn-icon btn-icon-remove';
  removeBtn.title = 'Remover arquivo';
  removeBtn.setAttribute('aria-label', 'Remover arquivo');
  removeBtn.textContent = '×';
  removeBtn.addEventListener('click', onClear);

  actions.append(previewBtn, removeBtn);
  chipEl.append(info, actions);
}

async function loadSinglePdfFile(file) {
  const isPdf =
    file.type === 'application/pdf' ||
    file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    throw new Error(`O arquivo "${file.name}" não é um PDF válido.`);
  }

  const bytes = await fileToUint8Array(file);
  const info = await inspectPdf(bytes, window.PDFLib);
  if (info.error) {
    throw new Error(info.error);
  }

  return {
    name: file.name,
    bytes,
    pageCount: info.pageCount,
  };
}

/**
 * Ferramenta: Imagens -> PDF
 * @param {HTMLElement} container
 */
export function initImagesToPdfTool(container) {
  container.innerHTML = `
    <div class="card workspace-card">
      <div class="panel-header">
        <h2 class="panel-title">Imagens para PDF</h2>
        <p class="panel-desc">Converta imagens PNG, JPEG ou WebP em um único arquivo PDF na ordem desejada.</p>
      </div>

      <div class="dropzone" role="button" tabindex="0" aria-label="Selecionar ou arrastar imagens">
        <input class="sr-only" type="file" accept="image/png,image/jpeg,image/webp" multiple>
        <p class="dropzone-title">Arraste suas imagens aqui</p>
        <p class="dropzone-hint">ou <span class="dropzone-link">clique para escolher</span></p>
        <p class="dropzone-meta">Aceita <code>.png</code>, <code>.jpg</code> e <code>.webp</code></p>
      </div>

      <div class="img-workspace" hidden>
        <div class="toolbar">
          <div class="toolbar-summary">
            <p class="summary-counter"></p>
          </div>
          <button type="button" class="btn btn-ghost btn-danger-text js-clear-imgs">Limpar lista</button>
        </div>

        <ol class="pdf-list js-img-list" aria-label="Lista ordenada de imagens"></ol>

        <div class="form-grid">
          <div class="field">
            <label for="img-page-size">Tamanho da página</label>
            <select id="img-page-size">
              <option value="a4" selected>A4</option>
              <option value="letter">Carta (Letter)</option>
              <option value="fit">Ajustar à imagem</option>
            </select>
          </div>

          <div class="field">
            <label for="img-orientation">Orientação</label>
            <select id="img-orientation">
              <option value="portrait" selected>Retrato</option>
              <option value="landscape">Paisagem</option>
            </select>
          </div>

          <div class="field">
            <label for="img-margin">Margem</label>
            <select id="img-margin">
              <option value="0">Sem margem (0 mm)</option>
              <option value="10" selected>Pequena (10 mm)</option>
              <option value="20">Média (20 mm)</option>
            </select>
          </div>
        </div>

        <div class="panel-actions">
          <button type="button" class="btn btn-primary js-convert-imgs">Converter e Baixar PDF</button>
        </div>
      </div>
    </div>
  `;

  const dropzone = container.querySelector('.dropzone');
  const fileInput = container.querySelector('input[type="file"]');
  const workspace = container.querySelector('.img-workspace');
  const summaryEl = container.querySelector('.summary-counter');
  const listEl = container.querySelector('.js-img-list');
  const clearBtn = container.querySelector('.js-clear-imgs');
  const pageSizeEl = container.querySelector('#img-page-size');
  const orientationEl = container.querySelector('#img-orientation');
  const marginEl = container.querySelector('#img-margin');
  const convertBtn = container.querySelector('.js-convert-imgs');

  let items = [];
  let nextId = 1;

  const updateOrientationState = () => {
    orientationEl.disabled = pageSizeEl.value === 'fit';
  };
  pageSizeEl.addEventListener('change', updateOrientationState);

  const renderList = () => {
    listEl.innerHTML = '';
    if (items.length === 0) {
      workspace.hidden = true;
      return;
    }

    workspace.hidden = false;
    const totalBytes = items.reduce((acc, item) => acc + item.size, 0);
    summaryEl.textContent = `${pluralize(items.length, 'imagem', 'imagens')} • ${formatBytes(totalBytes)}`;

    items.forEach((item, index) => {
      const li = document.createElement('li');
      li.className = 'pdf-item';

      const thumb = document.createElement('img');
      thumb.src = item.previewUrl;
      thumb.alt = item.name;
      thumb.width = 40;
      thumb.height = 40;
      thumb.style.objectFit = 'cover';
      thumb.style.borderRadius = '6px';

      const badge = document.createElement('span');
      badge.className = 'order-badge';
      badge.textContent = String(index + 1);

      const info = document.createElement('div');
      info.className = 'file-info';

      const nameEl = document.createElement('p');
      nameEl.className = 'file-name';
      nameEl.textContent = item.name;
      nameEl.title = item.name;

      const metaEl = document.createElement('p');
      metaEl.className = 'file-meta';
      metaEl.textContent = formatBytes(item.size);

      info.append(nameEl, metaEl);

      const actions = document.createElement('div');
      actions.className = 'item-actions';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'btn btn-icon';
      upBtn.textContent = '↑';
      upBtn.title = 'Mover para cima';
      upBtn.disabled = index === 0;
      upBtn.addEventListener('click', () => {
        [items[index - 1], items[index]] = [items[index], items[index - 1]];
        renderList();
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'btn btn-icon';
      downBtn.textContent = '↓';
      downBtn.title = 'Mover para baixo';
      downBtn.disabled = index === items.length - 1;
      downBtn.addEventListener('click', () => {
        [items[index], items[index + 1]] = [items[index + 1], items[index]];
        renderList();
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn btn-icon btn-icon-remove';
      removeBtn.textContent = '×';
      removeBtn.title = 'Remover imagem';
      removeBtn.addEventListener('click', () => {
        URL.revokeObjectURL(item.previewUrl);
        items = items.filter((entry) => entry.id !== item.id);
        renderList();
      });

      actions.append(upBtn, downBtn, removeBtn);
      li.append(badge, thumb, info, actions);
      listEl.append(li);
    });
  };

  wireDropzone(dropzone, fileInput, (files) => {
    const valid = files.filter((f) =>
      ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes((f.type || '').toLowerCase()) ||
      /\.(png|jpe?g|webp)$/i.test(f.name)
    );

    if (valid.length === 0) {
      setStatus('Selecione imagens PNG, JPEG ou WebP válidas.', 'error');
      return;
    }

    for (const file of valid) {
      items.push({
        id: nextId++,
        file,
        name: file.name,
        size: file.size,
        previewUrl: URL.createObjectURL(file),
      });
    }

    setStatus('');
    renderList();
  });

  clearBtn.addEventListener('click', () => {
    for (const item of items) {
      URL.revokeObjectURL(item.previewUrl);
    }
    items = [];
    renderList();
    setStatus('');
  });

  convertBtn.addEventListener('click', async () => {
    if (items.length === 0) {
      return;
    }

    convertBtn.disabled = true;
    const origText = convertBtn.textContent;
    convertBtn.textContent = 'Convertendo...';

    try {
      setStatus('Preparando imagens e gerando PDF...', 'info');
      const prepared = [];
      for (const item of items) {
        prepared.push(await prepareImageForPdf(item.file));
      }

      const pdfBytes = await imagesToPdf(
        prepared,
        {
          pageSize: pageSizeEl.value,
          orientation: orientationEl.value,
          marginMm: Number(marginEl.value),
        },
        window.PDFLib
      );

      triggerDownload(pdfBytes, 'imagens-unidas.pdf');
      setStatus('PDF gerado com sucesso!', 'success');
    } catch (err) {
      setStatus(err?.message || 'Erro ao converter imagens para PDF.', 'error');
    } finally {
      convertBtn.disabled = false;
      convertBtn.textContent = origText;
    }
  });
}

/**
 * Ferramenta: PDF -> Imagens
 * @param {HTMLElement} container
 */
export function initPdfToImagesTool(container) {
  container.innerHTML = `
    <div class="card workspace-card">
      <div class="panel-header">
        <h2 class="panel-title">PDF para Imagens</h2>
        <p class="panel-desc">Renderize cada página do PDF como imagem PNG ou JPEG para baixar individualmente ou em ZIP.</p>
      </div>

      <div class="dropzone" role="button" tabindex="0" aria-label="Selecionar arquivo PDF">
        <input class="sr-only" type="file" accept=".pdf,application/pdf">
        <p class="dropzone-title">Arraste um arquivo PDF aqui</p>
        <p class="dropzone-hint">ou <span class="dropzone-link">clique para escolher</span></p>
        <p class="dropzone-meta">Aceita um arquivo <code>.pdf</code></p>
      </div>

      <div class="file-chip" hidden></div>

      <div class="js-pdf2img-options" hidden>
        <div class="form-grid">
          <div class="field">
            <label for="p2i-format">Formato</label>
            <select id="p2i-format">
              <option value="png" selected>PNG</option>
              <option value="jpeg">JPEG</option>
            </select>
          </div>

          <div class="field">
            <label for="p2i-scale">Escala (qualidade)</label>
            <select id="p2i-scale">
              <option value="1">1x (Padrão)</option>
              <option value="1.5" selected>1,5x (Alta)</option>
              <option value="2">2x (Muito alta)</option>
            </select>
          </div>
        </div>

        <div class="panel-actions">
          <button type="button" class="btn btn-primary js-render-pages">Converter páginas</button>
          <button type="button" class="btn btn-ghost js-download-zip" hidden>Baixar todas (.zip)</button>
        </div>

        <div class="thumb-grid js-thumb-grid" hidden></div>
      </div>
    </div>
  `;

  const dropzone = container.querySelector('.dropzone');
  const fileInput = container.querySelector('input[type="file"]');
  const chipEl = container.querySelector('.file-chip');
  const optionsBox = container.querySelector('.js-pdf2img-options');
  const formatEl = container.querySelector('#p2i-format');
  const scaleEl = container.querySelector('#p2i-scale');
  const renderBtn = container.querySelector('.js-render-pages');
  const zipBtn = container.querySelector('.js-download-zip');
  const gridEl = container.querySelector('.js-thumb-grid');

  let state = { name: '', bytes: null, pageCount: 0 };
  let renderedPages = [];

  const reset = () => {
    state = { name: '', bytes: null, pageCount: 0 };
    renderedPages = [];
    renderPdfChip(chipEl, state, reset);
    optionsBox.hidden = true;
    gridEl.hidden = true;
    gridEl.innerHTML = '';
    zipBtn.hidden = true;
    setStatus('');
  };

  wireDropzone(dropzone, fileInput, async ([file]) => {
    try {
      setStatus('Lendo PDF...', 'info');
      state = await loadSinglePdfFile(file);
      renderedPages = [];
      renderPdfChip(chipEl, state, reset);
      optionsBox.hidden = false;
      gridEl.hidden = true;
      gridEl.innerHTML = '';
      zipBtn.hidden = true;
      setStatus('');
    } catch (err) {
      setStatus(err?.message || 'Erro ao carregar PDF.', 'error');
    }
  });

  renderBtn.addEventListener('click', async () => {
    if (!state.bytes) {
      return;
    }

    renderBtn.disabled = true;
    const origText = renderBtn.textContent;
    renderBtn.textContent = 'Convertendo...';

    try {
      const format = formatEl.value;
      const scale = Number(scaleEl.value);
      setStatus('Renderizando páginas do PDF...', 'info');
      renderedPages = await renderPdfPagesToImages(state.bytes, { format, scale });

      gridEl.innerHTML = '';
      const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png';

      for (const page of renderedPages) {
        const card = document.createElement('div');
        card.className = 'thumb-card';

        const img = document.createElement('img');
        img.src = page.dataUrl;
        img.alt = `Página ${page.pageNumber}`;

        const label = document.createElement('span');
        label.className = 'thumb-label';
        label.textContent = `Página ${page.pageNumber}`;

        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'btn btn-ghost';
        dlBtn.textContent = 'Baixar';
        dlBtn.addEventListener('click', () => {
          triggerDownload(page.bytes, page.name, mimeType);
        });

        card.append(img, label, dlBtn);
        gridEl.append(card);
      }

      gridEl.hidden = false;
      zipBtn.hidden = renderedPages.length === 0;
      setStatus(
        `${pluralize(renderedPages.length, 'página convertida', 'páginas convertidas')} com sucesso!`,
        'success'
      );
    } catch (err) {
      setStatus(err?.message || 'Erro ao converter páginas em imagens.', 'error');
    } finally {
      renderBtn.disabled = false;
      renderBtn.textContent = origText;
    }
  });

  zipBtn.addEventListener('click', async () => {
    if (renderedPages.length === 0) {
      return;
    }

    zipBtn.disabled = true;
    try {
      const base = stripExtension(state.name, 'paginas');
      await triggerZipDownload(
        renderedPages.map((p) => ({ name: p.name, bytes: p.bytes })),
        `${base}-imagens.zip`
      );
      setStatus('Arquivo ZIP baixado com sucesso!', 'success');
    } catch (err) {
      setStatus(err?.message || 'Erro ao gerar arquivo ZIP.', 'error');
    } finally {
      zipBtn.disabled = false;
    }
  });
}

/**
 * Ferramenta: Texto / Markdown -> PDF
 * @param {HTMLElement} container
 */
export function initTextToPdfTool(container) {
  container.innerHTML = `
    <div class="card workspace-card">
      <div class="panel-header">
        <h2 class="panel-title">Texto / Markdown para PDF</h2>
        <p class="panel-desc">Escreva ou cole um texto simples ou Markdown básico e gere um PDF A4 paginado.</p>
      </div>

      <div class="form-grid">
        <div class="field">
          <label for="txt-title">Título do documento (opcional)</label>
          <input id="txt-title" type="text" placeholder="Ex: Resumo da Aula">
        </div>

        <div class="field">
          <label for="txt-font-size">Tamanho da fonte</label>
          <select id="txt-font-size">
            <option value="10">10 pt</option>
            <option value="11" selected>11 pt (Padrão)</option>
            <option value="12">12 pt</option>
            <option value="14">14 pt</option>
          </select>
        </div>
      </div>

      <div class="field">
        <label for="txt-content">Conteúdo</label>
        <textarea
          id="txt-content"
          rows="10"
          placeholder="# Título principal&#10;## Subtítulo&#10;- Item de lista&#10;- Outro item&#10;&#10;Parágrafo normal com texto livre..."
        ></textarea>
      </div>

      <div class="panel-actions">
        <button type="button" class="btn btn-primary js-generate-txt-pdf">Gerar e Baixar PDF</button>
      </div>
    </div>
  `;

  const titleEl = container.querySelector('#txt-title');
  const fontSizeEl = container.querySelector('#txt-font-size');
  const contentEl = container.querySelector('#txt-content');
  const generateBtn = container.querySelector('.js-generate-txt-pdf');

  generateBtn.addEventListener('click', async () => {
    const title = titleEl.value.trim();
    const text = contentEl.value;

    if (!title && !text.trim()) {
      setStatus('Digite um título ou conteúdo antes de gerar o PDF.', 'error');
      contentEl.focus();
      return;
    }

    generateBtn.disabled = true;
    const origText = generateBtn.textContent;
    generateBtn.textContent = 'Gerando...';

    try {
      const pdfBytes = await textMarkdownToPdf(
        text,
        { title, fontSize: Number(fontSizeEl.value) },
        window.PDFLib
      );
      const filename = title
        ? `${title.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'documento'}.pdf`
        : 'texto-para-pdf.pdf';
      triggerDownload(pdfBytes, filename);
      setStatus('PDF gerado e baixado com sucesso!', 'success');
    } catch (err) {
      setStatus(err?.message || 'Erro ao gerar PDF a partir do texto.', 'error');
    } finally {
      generateBtn.disabled = false;
      generateBtn.textContent = origText;
    }
  });
}

/**
 * Ferramenta: Extrair Texto do PDF
 * @param {HTMLElement} container
 */
export function initExtractTextTool(container) {
  container.innerHTML = `
    <div class="card workspace-card">
      <div class="panel-header">
        <h2 class="panel-title">Extrair Texto</h2>
        <p class="panel-desc">Extraia o texto de um PDF para copiar ou baixar nos formatos .txt e .md.</p>
      </div>

      <div class="dropzone" role="button" tabindex="0" aria-label="Selecionar arquivo PDF">
        <input class="sr-only" type="file" accept=".pdf,application/pdf">
        <p class="dropzone-title">Arraste um arquivo PDF aqui</p>
        <p class="dropzone-hint">ou <span class="dropzone-link">clique para escolher</span></p>
        <p class="dropzone-meta">Aceita um arquivo <code>.pdf</code></p>
      </div>

      <div class="file-chip" hidden></div>

      <div class="js-extract-workspace" hidden>
        <div class="panel-actions">
          <button type="button" class="btn btn-primary js-extract-btn">Extrair texto</button>
          <button type="button" class="btn btn-ghost js-copy-btn" disabled>Copiar texto</button>
          <button type="button" class="btn btn-ghost js-dl-txt" disabled>Baixar .txt</button>
          <button type="button" class="btn btn-ghost js-dl-md" disabled>Baixar .md</button>
        </div>

        <div class="field">
          <label for="extract-output">Texto extraído</label>
          <textarea id="extract-output" class="text-output" rows="12" readonly placeholder="O texto extraído aparecerá aqui..."></textarea>
        </div>
      </div>
    </div>
  `;

  const dropzone = container.querySelector('.dropzone');
  const fileInput = container.querySelector('input[type="file"]');
  const chipEl = container.querySelector('.file-chip');
  const workspace = container.querySelector('.js-extract-workspace');
  const extractBtn = container.querySelector('.js-extract-btn');
  const copyBtn = container.querySelector('.js-copy-btn');
  const dlTxtBtn = container.querySelector('.js-dl-txt');
  const dlMdBtn = container.querySelector('.js-dl-md');
  const outputEl = container.querySelector('#extract-output');

  let state = { name: '', bytes: null, pageCount: 0 };
  let extracted = { fullText: '', markdownText: '' };

  const setExportEnabled = (enabled) => {
    copyBtn.disabled = !enabled;
    dlTxtBtn.disabled = !enabled;
    dlMdBtn.disabled = !enabled;
  };

  const reset = () => {
    state = { name: '', bytes: null, pageCount: 0 };
    extracted = { fullText: '', markdownText: '' };
    renderPdfChip(chipEl, state, reset);
    workspace.hidden = true;
    outputEl.value = '';
    setExportEnabled(false);
    setStatus('');
  };

  const runExtraction = async () => {
    if (!state.bytes) {
      return;
    }

    extractBtn.disabled = true;
    const origText = extractBtn.textContent;
    extractBtn.textContent = 'Extraindo...';

    try {
      setStatus('Extraindo texto do PDF...', 'info');
      const result = await extractPdfText(state.bytes);
      extracted = {
        fullText: result.fullText || '',
        markdownText: result.markdownText || '',
      };
      outputEl.value = extracted.fullText;

      if (!extracted.fullText) {
        setExportEnabled(false);
        setStatus('Nenhum texto selecionável encontrado (o PDF pode conter apenas imagens).', 'info');
      } else {
        setExportEnabled(true);
        setStatus(`Texto extraído de ${pluralize(result.pageCount, 'página', 'páginas')}.`, 'success');
      }
    } catch (err) {
      setExportEnabled(false);
      setStatus(err?.message || 'Erro ao extrair texto do PDF.', 'error');
    } finally {
      extractBtn.disabled = false;
      extractBtn.textContent = origText;
    }
  };

  wireDropzone(dropzone, fileInput, async ([file]) => {
    try {
      setStatus('Lendo PDF...', 'info');
      state = await loadSinglePdfFile(file);
      renderPdfChip(chipEl, state, reset);
      workspace.hidden = false;
      outputEl.value = '';
      setExportEnabled(false);
      await runExtraction();
    } catch (err) {
      setStatus(err?.message || 'Erro ao carregar PDF.', 'error');
    }
  });

  extractBtn.addEventListener('click', runExtraction);

  copyBtn.addEventListener('click', async () => {
    if (!outputEl.value) {
      return;
    }
    try {
      await navigator.clipboard.writeText(outputEl.value);
      setStatus('Texto copiado para a área de transferência.', 'success');
    } catch {
      outputEl.select();
      document.execCommand('copy');
      setStatus('Texto copiado para a área de transferência.', 'success');
    }
  });

  dlTxtBtn.addEventListener('click', () => {
    if (!extracted.fullText) {
      return;
    }
    const base = stripExtension(state.name, 'texto');
    triggerDownload(
      new TextEncoder().encode(extracted.fullText),
      `${base}.txt`,
      'text/plain;charset=utf-8'
    );
  });

  dlMdBtn.addEventListener('click', () => {
    if (!extracted.markdownText) {
      return;
    }
    const base = stripExtension(state.name, 'texto');
    triggerDownload(
      new TextEncoder().encode(extracted.markdownText),
      `${base}.md`,
      'text/markdown;charset=utf-8'
    );
  });
}

/**
 * Ferramenta: Comprimir PDF
 * @param {HTMLElement} container
 */
export function initCompressTool(container) {
  const LEVELS = {
    leve: { scale: 1.5, quality: 0.82 },
    equilibrado: { scale: 1.2, quality: 0.65 },
    forte: { scale: 1.0, quality: 0.45 },
  };

  container.innerHTML = `
    <div class="card workspace-card">
      <div class="panel-header">
        <h2 class="panel-title">Comprimir PDF</h2>
        <p class="panel-desc">Reduza o tamanho do arquivo rasterizando páginas em JPEG otimizado localmente.</p>
      </div>

      <div class="dropzone" role="button" tabindex="0" aria-label="Selecionar arquivo PDF">
        <input class="sr-only" type="file" accept=".pdf,application/pdf">
        <p class="dropzone-title">Arraste um arquivo PDF aqui</p>
        <p class="dropzone-hint">ou <span class="dropzone-link">clique para escolher</span></p>
        <p class="dropzone-meta">Aceita um arquivo <code>.pdf</code></p>
      </div>

      <div class="file-chip" hidden></div>

      <div class="js-compress-workspace" hidden>
        <div class="form-grid">
          <div class="field">
            <label for="compress-level">Nível de compressão</label>
            <select id="compress-level">
              <option value="leve">Leve (melhor qualidade)</option>
              <option value="equilibrado" selected>Equilibrado (recomendado)</option>
              <option value="forte">Forte (menor arquivo)</option>
            </select>
          </div>
        </div>

        <div class="compress-stats" hidden></div>

        <div class="panel-actions">
          <button type="button" class="btn btn-primary js-compress-btn">Comprimir PDF</button>
        </div>
      </div>
    </div>
  `;

  const dropzone = container.querySelector('.dropzone');
  const fileInput = container.querySelector('input[type="file"]');
  const chipEl = container.querySelector('.file-chip');
  const workspace = container.querySelector('.js-compress-workspace');
  const levelEl = container.querySelector('#compress-level');
  const statsEl = container.querySelector('.compress-stats');
  const compressBtn = container.querySelector('.js-compress-btn');

  let state = { name: '', bytes: null, pageCount: 0 };

  const reset = () => {
    state = { name: '', bytes: null, pageCount: 0 };
    renderPdfChip(chipEl, state, reset);
    workspace.hidden = true;
    statsEl.hidden = true;
    statsEl.innerHTML = '';
    setStatus('');
  };

  wireDropzone(dropzone, fileInput, async ([file]) => {
    try {
      setStatus('Lendo PDF...', 'info');
      state = await loadSinglePdfFile(file);
      renderPdfChip(chipEl, state, reset);
      workspace.hidden = false;
      statsEl.hidden = true;
      statsEl.innerHTML = '';
      setStatus('');
    } catch (err) {
      setStatus(err?.message || 'Erro ao carregar PDF.', 'error');
    }
  });

  compressBtn.addEventListener('click', async () => {
    if (!state.bytes) {
      return;
    }

    compressBtn.disabled = true;
    const origText = compressBtn.textContent;
    compressBtn.textContent = 'Comprimindo...';

    try {
      const preset = LEVELS[levelEl.value] || LEVELS.equilibrado;
      setStatus('Comprimindo páginas do PDF...', 'info');

      const jpegPages = await renderPdfPagesToImages(state.bytes, {
        format: 'jpeg',
        scale: preset.scale,
        quality: preset.quality,
      });

      const compressedBytes = await rebuildPdfFromImages(jpegPages, window.PDFLib);

      const originalSize = state.bytes.byteLength;
      const finalSize = compressedBytes.byteLength;
      const diffPct = originalSize > 0
        ? Math.round(((originalSize - finalSize) / originalSize) * 100)
        : 0;

      statsEl.hidden = false;
      statsEl.innerHTML = `
        <span>Original: <strong>${formatBytes(originalSize)}</strong></span>
        <span>Final: <strong>${formatBytes(finalSize)}</strong></span>
        <span>Redução: <strong>${diffPct > 0 ? `${diffPct}%` : '0% (arquivo já otimizado)'}</strong></span>
      `;

      triggerDownload(compressedBytes, 'pdf-comprimido.pdf');
      setStatus('PDF comprimido com sucesso!', 'success');
    } catch (err) {
      setStatus(err?.message || 'Erro ao comprimir PDF.', 'error');
    } finally {
      compressBtn.disabled = false;
      compressBtn.textContent = origText;
    }
  });
}
