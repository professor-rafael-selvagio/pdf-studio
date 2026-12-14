import { inspectPdf, reorderItems, sanitizeOutputFilename } from '../pdfMerger.js';
import { cropPdf, organizePdf, splitPdf } from '../pdfTools.js';
import {
  fileToUint8Array,
  formatBytes,
  openPreview,
  pluralize,
  renderPdfThumbnails,
  setStatus,
  triggerDownload,
  triggerZipDownload,
} from '../uiHelpers.js';

function isPdfCandidate(file) {
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  return type === 'application/pdf' || name.endsWith('.pdf');
}

function getBaseFilename(name) {
  return String(name || 'documento').replace(/\.pdf$/i, '').trim() || 'documento';
}

/**
 * Configura uma área de seleção de PDF único com dropzone e .file-chip.
 */
function setupSinglePdfPicker(uploadCard, chipSlot, { ariaLabel, onLoaded, onCleared }) {
  uploadCard.innerHTML = `
    <div
      class="dropzone"
      role="button"
      tabindex="0"
      aria-label="${ariaLabel}"
    >
      <input class="sr-only" type="file" accept=".pdf,application/pdf">
      <div class="dropzone-icon" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
          <line x1="12" y1="18" x2="12" y2="12"></line>
          <line x1="9" y1="15" x2="15" y2="15"></line>
        </svg>
      </div>
      <p class="dropzone-title">Arraste seu arquivo PDF aqui</p>
      <p class="dropzone-hint">ou <span class="dropzone-link">clique para escolher do dispositivo</span></p>
      <p class="dropzone-meta">Arquivo único <code>.pdf</code> • Processamento local</p>
    </div>
  `;

  const dropzone = uploadCard.querySelector('.dropzone');
  const fileInput = uploadCard.querySelector('input[type="file"]');
  let busy = false;

  function renderChip(fileData) {
    if (!fileData) {
      chipSlot.innerHTML = '';
      uploadCard.hidden = false;
      return;
    }

    uploadCard.hidden = true;
    const metaText = `${formatBytes(fileData.size)} • ${pluralize(fileData.pageCount, 'página', 'páginas')}`;

    chipSlot.innerHTML = `
      <div class="file-chip">
        <div class="file-chip-info">
          <p class="file-chip-name"></p>
          <p class="file-chip-meta"></p>
        </div>
        <div class="file-chip-actions">
          <button type="button" data-action="preview" class="btn btn-ghost">Visualizar</button>
          <button type="button" data-action="change" class="btn btn-ghost">Trocar</button>
          <button type="button" data-action="remove" class="btn btn-ghost btn-danger-text">Remover</button>
        </div>
      </div>
    `;

    const nameEl = chipSlot.querySelector('.file-chip-name');
    nameEl.textContent = fileData.name;
    nameEl.title = fileData.name;
    chipSlot.querySelector('.file-chip-meta').textContent = metaText;

    chipSlot.querySelector('[data-action="preview"]').addEventListener('click', () => {
      openPreview(fileData.bytes, fileData.name, metaText);
    });

    chipSlot.querySelector('[data-action="change"]').addEventListener('click', () => {
      if (!busy) {
        fileInput.click();
      }
    });

    chipSlot.querySelector('[data-action="remove"]').addEventListener('click', () => {
      if (busy) {
        return;
      }
      renderChip(null);
      setStatus('', 'info');
      onCleared();
    });
  }

  async function processFile(file) {
    if (!file) {
      return;
    }
    if (!window.PDFLib) {
      setStatus('Erro ao carregar a biblioteca PDF local. Recarregue a página.', 'error');
      return;
    }
    if (!isPdfCandidate(file)) {
      setStatus(`"${file.name}" não é um arquivo PDF válido.`, 'error');
      return;
    }

    setStatus(`Lendo "${file.name}"...`, 'info');
    try {
      const bytes = await fileToUint8Array(file);
      const inspection = await inspectPdf(bytes, window.PDFLib);
      if (inspection.error) {
        setStatus(`"${file.name}": ${inspection.error}`, 'error');
        return;
      }

      const fileData = {
        name: file.name,
        size: file.size,
        pageCount: inspection.pageCount,
        bytes,
      };
      renderChip(fileData);
      setStatus(`"${file.name}" carregado (${pluralize(fileData.pageCount, 'página', 'páginas')}).`, 'success');
      await onLoaded(fileData);
    } catch {
      setStatus(`Não foi possível ler o arquivo "${file.name}".`, 'error');
    }
  }

  dropzone.addEventListener('click', () => {
    if (!busy) {
      fileInput.click();
    }
  });

  dropzone.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && !busy) {
      event.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    await processFile(file);
  });

  dropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    dropzone.classList.add('is-drag-over');
  });

  dropzone.addEventListener('dragleave', (event) => {
    if (!dropzone.contains(event.relatedTarget)) {
      dropzone.classList.remove('is-drag-over');
    }
  });

  dropzone.addEventListener('drop', async (event) => {
    event.preventDefault();
    dropzone.classList.remove('is-drag-over');
    const file = event.dataTransfer?.files?.[0];
    await processFile(file);
  });

  return {
    setBusy(nextBusy) {
      busy = nextBusy;
      for (const btn of chipSlot.querySelectorAll('button')) {
        btn.disabled = nextBusy;
      }
    },
  };
}

/**
 * Inicializa a ferramenta de Dividir PDF.
 * @param {HTMLElement} container
 */
export function initSplitTool(container) {
  if (!container) {
    return;
  }

  container.innerHTML = `
    <div class="panel-header">
      <h2 class="panel-title">Dividir PDF</h2>
      <p class="panel-desc">Extraia um intervalo de páginas ou separe cada página em um PDF individual (.zip).</p>
    </div>

    <section class="card upload-card"></section>

    <section class="card workspace-card" hidden>
      <div class="chip-slot"></div>

      <div class="form-grid" style="margin-top: 16px;">
        <div class="field field-full">
          <label>Modo de divisão</label>
          <div class="radio-group">
            <label class="radio-option">
              <input type="radio" name="split-mode" value="ranges" checked>
              <span>Extrair intervalo de páginas (PDF)</span>
            </label>
            <label class="radio-option">
              <input type="radio" name="split-mode" value="each">
              <span>Separar cada página em um PDF (.zip)</span>
            </label>
          </div>
        </div>

        <div class="field" data-range-group>
          <label for="split-ranges">Páginas ou intervalos</label>
          <input id="split-ranges" type="text" placeholder="Ex: 1-3, 5, 8-10" autocomplete="off">
          <p class="field-hint">Informe números separados por vírgula ou intervalos com hífen.</p>
        </div>

        <div class="field" data-range-group>
          <label for="split-output-name">Nome do arquivo de saída</label>
          <input id="split-output-name" type="text" placeholder="paginas-selecionadas.pdf" autocomplete="off">
        </div>
      </div>

      <div class="panel-actions">
        <button type="button" data-action="split" class="btn btn-primary">Dividir PDF</button>
      </div>
    </section>
  `;

  const uploadCard = container.querySelector('.upload-card');
  const workspaceCard = container.querySelector('.workspace-card');
  const chipSlot = container.querySelector('.chip-slot');
  const modeInputs = container.querySelectorAll('input[name="split-mode"]');
  const rangeGroups = container.querySelectorAll('[data-range-group]');
  const rangesInput = container.querySelector('#split-ranges');
  const outputNameInput = container.querySelector('#split-output-name');
  const splitBtn = container.querySelector('[data-action="split"]');

  let currentFile = null;
  let isProcessing = false;

  function getSelectedMode() {
    const checked = container.querySelector('input[name="split-mode"]:checked');
    return checked?.value || 'ranges';
  }

  function syncModeVisibility() {
    const isRanges = getSelectedMode() === 'ranges';
    for (const group of rangeGroups) {
      group.hidden = !isRanges;
    }
  }

  const picker = setupSinglePdfPicker(uploadCard, chipSlot, {
    ariaLabel: 'Selecionar ou arrastar um arquivo PDF para dividir',
    onLoaded(fileData) {
      currentFile = fileData;
      workspaceCard.hidden = false;
      rangesInput.value = fileData.pageCount > 1 ? `1-${fileData.pageCount}` : '1';
      outputNameInput.value = `${getBaseFilename(fileData.name)}-recorte.pdf`;
      syncModeVisibility();
    },
    onCleared() {
      currentFile = null;
      workspaceCard.hidden = true;
    },
  });

  for (const radio of modeInputs) {
    radio.addEventListener('change', syncModeVisibility);
  }

  splitBtn.addEventListener('click', async () => {
    if (!currentFile || isProcessing) {
      return;
    }

    const mode = getSelectedMode();
    isProcessing = true;
    picker.setBusy(true);
    splitBtn.disabled = true;
    splitBtn.textContent = 'Dividindo...';
    setStatus('Processando divisão do PDF...', 'info');

    try {
      if (mode === 'ranges') {
        const outputName = sanitizeOutputFilename(outputNameInput.value || `${getBaseFilename(currentFile.name)}-paginas.pdf`);
        const result = await splitPdf(
          currentFile.bytes,
          { mode: 'ranges', ranges: rangesInput.value, outputName },
          window.PDFLib
        );
        triggerDownload(result.files[0].bytes, result.files[0].name);
        setStatus(`PDF "${result.files[0].name}" gerado com sucesso.`, 'success');
      } else {
        const result = await splitPdf(currentFile.bytes, { mode: 'each' }, window.PDFLib);
        const zipName = `${getBaseFilename(currentFile.name)}-paginas.zip`;
        await triggerZipDownload(result.files, zipName);
        setStatus(
          `Arquivo "${zipName}" gerado com ${pluralize(result.files.length, 'página', 'páginas')}.`,
          'success'
        );
      }
    } catch (err) {
      setStatus(err?.message || 'Não foi possível dividir o PDF.', 'error');
    } finally {
      isProcessing = false;
      picker.setBusy(false);
      splitBtn.disabled = false;
      splitBtn.textContent = 'Dividir PDF';
    }
  });
}

/**
 * Inicializa a ferramenta de Organizar Páginas.
 * @param {HTMLElement} container
 */
export function initOrganizeTool(container) {
  if (!container) {
    return;
  }

  container.innerHTML = `
    <div class="panel-header">
      <h2 class="panel-title">Organizar Páginas</h2>
      <p class="panel-desc">Reordene, gire ou remova páginas do seu PDF com visualização em miniaturas.</p>
    </div>

    <section class="card upload-card"></section>

    <section class="card workspace-card" hidden>
      <div class="chip-slot"></div>

      <div class="toolbar" style="margin-top: 16px;">
        <div class="toolbar-summary">
          <h3>Páginas do documento</h3>
          <p class="summary-counter">0 páginas ativas</p>
        </div>

        <div class="quick-actions">
          <button type="button" data-action="rotate-all" class="btn btn-ghost">Girar todas 90°</button>
          <button type="button" data-action="restore-all" class="btn btn-ghost" hidden>Restaurar removidas</button>
        </div>
      </div>

      <div class="thumb-grid" aria-label="Miniaturas das páginas"></div>

      <div class="panel-actions">
        <button type="button" data-action="save" class="btn btn-primary">Salvar PDF organizado</button>
      </div>
    </section>
  `;

  const uploadCard = container.querySelector('.upload-card');
  const workspaceCard = container.querySelector('.workspace-card');
  const chipSlot = container.querySelector('.chip-slot');
  const summaryCounter = container.querySelector('.summary-counter');
  const rotateAllBtn = container.querySelector('[data-action="rotate-all"]');
  const restoreAllBtn = container.querySelector('[data-action="restore-all"]');
  const thumbGrid = container.querySelector('.thumb-grid');
  const saveBtn = container.querySelector('[data-action="save"]');

  let currentFile = null;
  /** @type {Array<{ sourceIndex: number, pageNumber: number, dataUrl: string, rotationDelta: number, removed: boolean }>} */
  let pages = [];
  let isProcessing = false;

  function renderThumbnailsGrid() {
    const activeCount = pages.filter((p) => !p.removed).length;
    const removedCount = pages.length - activeCount;

    summaryCounter.textContent = `${pluralize(activeCount, 'página ativa', 'páginas ativas')} de ${pages.length}`;
    restoreAllBtn.hidden = removedCount === 0;
    rotateAllBtn.disabled = pages.length === 0 || isProcessing;
    restoreAllBtn.disabled = removedCount === 0 || isProcessing;
    saveBtn.disabled = activeCount === 0 || isProcessing;

    thumbGrid.innerHTML = '';

    pages.forEach((pageItem, index) => {
      const card = document.createElement('div');
      card.className = `thumb-card${pageItem.removed ? ' is-removed' : ''}`;

      const previewBox = document.createElement('div');
      previewBox.className = 'thumb-preview';

      const img = document.createElement('img');
      img.src = pageItem.dataUrl;
      img.alt = `Miniatura da página ${pageItem.pageNumber}`;
      img.style.transform = `rotate(${pageItem.rotationDelta}deg)`;
      previewBox.append(img);

      const label = document.createElement('div');
      label.className = 'thumb-label';
      const rotText = pageItem.rotationDelta !== 0 ? `${pageItem.rotationDelta}°` : '';
      label.innerHTML = `<span>Pág. ${pageItem.pageNumber}</span><span>${rotText}</span>`;

      const actions = document.createElement('div');
      actions.className = 'thumb-actions';

      const leftBtn = document.createElement('button');
      leftBtn.type = 'button';
      leftBtn.className = 'btn btn-icon';
      leftBtn.textContent = '←';
      leftBtn.title = 'Mover para a esquerda';
      leftBtn.disabled = index === 0 || isProcessing;
      leftBtn.addEventListener('click', () => {
        pages = reorderItems(pages, index, index - 1);
        renderThumbnailsGrid();
      });

      const rightBtn = document.createElement('button');
      rightBtn.type = 'button';
      rightBtn.className = 'btn btn-icon';
      rightBtn.textContent = '→';
      rightBtn.title = 'Mover para a direita';
      rightBtn.disabled = index === pages.length - 1 || isProcessing;
      rightBtn.addEventListener('click', () => {
        pages = reorderItems(pages, index, index + 1);
        renderThumbnailsGrid();
      });

      const rotateBtn = document.createElement('button');
      rotateBtn.type = 'button';
      rotateBtn.className = 'btn btn-icon';
      rotateBtn.textContent = '↻';
      rotateBtn.title = 'Girar 90° no sentido horário';
      rotateBtn.disabled = pageItem.removed || isProcessing;
      rotateBtn.addEventListener('click', () => {
        pageItem.rotationDelta = (pageItem.rotationDelta + 90) % 360;
        renderThumbnailsGrid();
      });

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = `btn btn-icon${pageItem.removed ? '' : ' btn-icon-remove'}`;
      toggleBtn.textContent = pageItem.removed ? '↺' : '×';
      toggleBtn.title = pageItem.removed ? 'Restaurar página' : 'Remover página';
      toggleBtn.disabled = isProcessing;
      toggleBtn.addEventListener('click', () => {
        pageItem.removed = !pageItem.removed;
        renderThumbnailsGrid();
      });

      actions.append(leftBtn, rightBtn, rotateBtn, toggleBtn);
      card.append(previewBox, label, actions);
      thumbGrid.append(card);
    });
  }

  const picker = setupSinglePdfPicker(uploadCard, chipSlot, {
    ariaLabel: 'Selecionar ou arrastar um arquivo PDF para organizar páginas',
    async onLoaded(fileData) {
      currentFile = fileData;
      workspaceCard.hidden = false;
      pages = [];
      thumbGrid.innerHTML = '';
      setStatus('Gerando miniaturas das páginas...', 'info');

      try {
        const thumbs = await renderPdfThumbnails(fileData.bytes, 0.35);
        pages = thumbs.map((t) => ({
          sourceIndex: t.pageNumber - 1,
          pageNumber: t.pageNumber,
          dataUrl: t.dataUrl,
          rotationDelta: 0,
          removed: false,
        }));
        renderThumbnailsGrid();
        setStatus(`Miniaturas prontas (${pluralize(pages.length, 'página', 'páginas')}).`, 'success');
      } catch (err) {
        setStatus(err?.message || 'Erro ao renderizar miniaturas do PDF.', 'error');
      }
    },
    onCleared() {
      currentFile = null;
      pages = [];
      workspaceCard.hidden = true;
      thumbGrid.innerHTML = '';
    },
  });

  rotateAllBtn.addEventListener('click', () => {
    if (isProcessing || pages.length === 0) {
      return;
    }
    for (const p of pages) {
      if (!p.removed) {
        p.rotationDelta = (p.rotationDelta + 90) % 360;
      }
    }
    renderThumbnailsGrid();
  });

  restoreAllBtn.addEventListener('click', () => {
    if (isProcessing) {
      return;
    }
    for (const p of pages) {
      p.removed = false;
    }
    renderThumbnailsGrid();
  });

  saveBtn.addEventListener('click', async () => {
    const activeOps = pages
      .filter((p) => !p.removed)
      .map((p) => ({ sourceIndex: p.sourceIndex, rotationDelta: p.rotationDelta }));

    if (!currentFile || activeOps.length === 0 || isProcessing) {
      return;
    }

    isProcessing = true;
    picker.setBusy(true);
    saveBtn.textContent = 'Salvando...';
    renderThumbnailsGrid();
    setStatus('Gerando PDF organizado...', 'info');

    try {
      const outBytes = await organizePdf(currentFile.bytes, activeOps, window.PDFLib);
      const outName = `${getBaseFilename(currentFile.name)}-organizado.pdf`;
      triggerDownload(outBytes, outName);
      setStatus(`PDF "${outName}" salvo com ${pluralize(activeOps.length, 'página', 'páginas')}.`, 'success');
    } catch (err) {
      setStatus(err?.message || 'Não foi possível salvar o PDF organizado.', 'error');
    } finally {
      isProcessing = false;
      picker.setBusy(false);
      saveBtn.textContent = 'Salvar PDF organizado';
      renderThumbnailsGrid();
    }
  });
}

/**
 * Inicializa a ferramenta de Recortar Páginas.
 * @param {HTMLElement} container
 */
export function initCropTool(container) {
  if (!container) {
    return;
  }

  container.innerHTML = `
    <div class="panel-header">
      <h2 class="panel-title">Recortar Páginas</h2>
      <p class="panel-desc">Remova margens em milímetros (Topo, Direita, Baixo e Esquerda) de todas as páginas ou de um intervalo.</p>
    </div>

    <section class="card upload-card"></section>

    <section class="card workspace-card" hidden>
      <div class="chip-slot"></div>

      <div class="form-grid" style="margin-top: 16px;">
        <div class="field">
          <label for="crop-top">Topo (mm)</label>
          <input id="crop-top" type="number" min="0" step="1" value="10">
        </div>
        <div class="field">
          <label for="crop-right">Direita (mm)</label>
          <input id="crop-right" type="number" min="0" step="1" value="10">
        </div>
        <div class="field">
          <label for="crop-bottom">Baixo (mm)</label>
          <input id="crop-bottom" type="number" min="0" step="1" value="10">
        </div>
        <div class="field">
          <label for="crop-left">Esquerda (mm)</label>
          <input id="crop-left" type="number" min="0" step="1" value="10">
        </div>
        <div class="field field-full">
          <label for="crop-ranges">Intervalo de páginas (opcional)</label>
          <input id="crop-ranges" type="text" placeholder="Vazio = todas as páginas (ex: 1-3, 5)" autocomplete="off">
        </div>
      </div>

      <div class="panel-actions">
        <button type="button" data-action="crop" class="btn btn-primary">Aplicar recorte e Baixar</button>
      </div>
    </section>
  `;

  const uploadCard = container.querySelector('.upload-card');
  const workspaceCard = container.querySelector('.workspace-card');
  const chipSlot = container.querySelector('.chip-slot');
  const topInput = container.querySelector('#crop-top');
  const rightInput = container.querySelector('#crop-right');
  const bottomInput = container.querySelector('#crop-bottom');
  const leftInput = container.querySelector('#crop-left');
  const rangesInput = container.querySelector('#crop-ranges');
  const cropBtn = container.querySelector('[data-action="crop"]');

  let currentFile = null;
  let isProcessing = false;

  const picker = setupSinglePdfPicker(uploadCard, chipSlot, {
    ariaLabel: 'Selecionar ou arrastar um arquivo PDF para recortar margens',
    onLoaded(fileData) {
      currentFile = fileData;
      workspaceCard.hidden = false;
    },
    onCleared() {
      currentFile = null;
      workspaceCard.hidden = true;
    },
  });

  cropBtn.addEventListener('click', async () => {
    if (!currentFile || isProcessing) {
      return;
    }

    isProcessing = true;
    picker.setBusy(true);
    cropBtn.disabled = true;
    cropBtn.textContent = 'Recortando...';
    setStatus('Aplicando recorte nas páginas...', 'info');

    try {
      const outBytes = await cropPdf(
        currentFile.bytes,
        {
          topMm: Number(topInput.value) || 0,
          rightMm: Number(rightInput.value) || 0,
          bottomMm: Number(bottomInput.value) || 0,
          leftMm: Number(leftInput.value) || 0,
          ranges: rangesInput.value,
        },
        window.PDFLib
      );
      const outName = `${getBaseFilename(currentFile.name)}-recortado.pdf`;
      triggerDownload(outBytes, outName);
      setStatus(`PDF "${outName}" recortado com sucesso.`, 'success');
    } catch (err) {
      setStatus(err?.message || 'Não foi possível aplicar o recorte.', 'error');
    } finally {
      isProcessing = false;
      picker.setBusy(false);
      cropBtn.disabled = false;
      cropBtn.textContent = 'Aplicar recorte e Baixar';
    }
  });
}
