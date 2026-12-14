import {
  inspectPdf,
  mergePdfs,
  reorderItems,
  sanitizeOutputFilename,
} from '../pdfMerger.js';
import {
  fileToUint8Array,
  formatBytes,
  openPreview,
  pluralize,
  setStatus,
  triggerDownload,
} from '../uiHelpers.js';

function isPdfCandidate(file) {
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  return type === 'application/pdf' || name.endsWith('.pdf');
}

/**
 * Inicializa a ferramenta de Juntar PDFs dentro do container informado.
 * @param {HTMLElement} container
 */
export function initMergeTool(container) {
  if (!container) {
    return;
  }

  container.innerHTML = `
    <div class="panel-header">
      <h2 class="panel-title">Juntar PDFs</h2>
      <p class="panel-desc">Combine vários arquivos PDF na ordem exata desejada.</p>
    </div>

    <section class="card upload-card">
      <div
        class="dropzone"
        role="button"
        tabindex="0"
        aria-label="Selecionar ou arrastar arquivos PDF para juntar"
      >
        <input
          class="sr-only"
          type="file"
          accept=".pdf,application/pdf"
          multiple
        >
        <div class="dropzone-icon" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
            <line x1="12" y1="18" x2="12" y2="12"></line>
            <line x1="9" y1="15" x2="15" y2="15"></line>
          </svg>
        </div>
        <p class="dropzone-title">Arraste seus arquivos PDF aqui</p>
        <p class="dropzone-hint">ou <span class="dropzone-link">clique para escolher do dispositivo</span></p>
        <p class="dropzone-meta">Aceita múltiplos arquivos <code>.pdf</code> • Sem limite de envio</p>
      </div>
    </section>

    <section class="card workspace-card" hidden>
      <div class="toolbar">
        <div class="toolbar-summary">
          <h3>Ordem dos arquivos</h3>
          <p class="summary-counter">0 arquivos • 0 páginas</p>
        </div>

        <div class="quick-actions" role="group" aria-label="Ordenação rápida e limpeza">
          <button type="button" data-action="sort-az" class="btn btn-ghost" title="Ordenar de A a Z">A→Z</button>
          <button type="button" data-action="sort-za" class="btn btn-ghost" title="Ordenar de Z a A">Z→A</button>
          <button type="button" data-action="reverse" class="btn btn-ghost" title="Inverter ordem atual">Inverter</button>
          <button type="button" data-action="clear" class="btn btn-ghost btn-danger-text" title="Remover todos os arquivos">Limpar</button>
        </div>
      </div>

      <p class="reorder-tip">
        Arraste pelo ícone <span aria-hidden="true">⋮⋮</span> ou use os botões <strong>↑</strong> e <strong>↓</strong> para definir a sequência final.
      </p>

      <ol class="pdf-list" aria-label="Lista ordenada de arquivos PDF"></ol>

      <div class="merge-bar">
        <div class="filename-field">
          <label for="merge-output-filename">Nome do arquivo final</label>
          <input
            id="merge-output-filename"
            type="text"
            placeholder="pdfs-unidos.pdf"
            autocomplete="off"
            spellcheck="false"
          >
        </div>

        <button type="button" data-action="merge" class="btn btn-primary">
          <span class="merge-btn-label">Juntar PDFs e Baixar</span>
        </button>
      </div>
    </section>
  `;

  const dropzone = container.querySelector('.dropzone');
  const fileInput = container.querySelector('input[type="file"]');
  const workspaceSection = container.querySelector('.workspace-card');
  const summaryCounter = container.querySelector('.summary-counter');
  const pdfList = container.querySelector('.pdf-list');
  const sortAzBtn = container.querySelector('[data-action="sort-az"]');
  const sortZaBtn = container.querySelector('[data-action="sort-za"]');
  const reverseBtn = container.querySelector('[data-action="reverse"]');
  const clearBtn = container.querySelector('[data-action="clear"]');
  const outputFilenameInput = container.querySelector('#merge-output-filename');
  const mergeBtn = container.querySelector('[data-action="merge"]');
  const mergeBtnLabel = container.querySelector('.merge-btn-label');

  /** @type {Array<{ id: string, name: string, size: number, pageCount: number, bytes: Uint8Array }>} */
  let pdfItems = [];
  let nextId = 1;
  let isMerging = false;
  let draggedIndex = null;

  function updateSummary() {
    const totalFiles = pdfItems.length;
    const totalPages = pdfItems.reduce((sum, item) => sum + item.pageCount, 0);
    summaryCounter.textContent = `${pluralize(totalFiles, 'arquivo', 'arquivos')} • ${pluralize(totalPages, 'página', 'páginas')}`;
  }

  function clearDropIndicators() {
    for (const el of pdfList.querySelectorAll('.pdf-item')) {
      el.classList.remove('drop-before', 'drop-after');
    }
  }

  function renderList() {
    workspaceSection.hidden = pdfItems.length === 0;
    updateSummary();

    const hasMultiple = pdfItems.length > 1;
    sortAzBtn.disabled = !hasMultiple || isMerging;
    sortZaBtn.disabled = !hasMultiple || isMerging;
    reverseBtn.disabled = !hasMultiple || isMerging;
    clearBtn.disabled = pdfItems.length === 0 || isMerging;
    mergeBtn.disabled = pdfItems.length === 0 || isMerging;

    pdfList.innerHTML = '';

    pdfItems.forEach((item, index) => {
      const li = document.createElement('li');
      li.className = 'pdf-item';
      li.draggable = !isMerging;
      li.dataset.index = String(index);

      const handle = document.createElement('span');
      handle.className = 'drag-handle';
      handle.title = 'Arrastar para reordenar';
      handle.setAttribute('aria-hidden', 'true');
      handle.textContent = '⋮⋮';

      const orderBadge = document.createElement('span');
      orderBadge.className = 'order-badge';
      orderBadge.textContent = String(index + 1);
      orderBadge.setAttribute('aria-label', `Posição ${index + 1}`);

      const info = document.createElement('div');
      info.className = 'file-info';

      const nameEl = document.createElement('p');
      nameEl.className = 'file-name';
      nameEl.textContent = item.name;
      nameEl.title = item.name;

      const metaText = `${formatBytes(item.size)} • ${pluralize(item.pageCount, 'página', 'páginas')}`;
      const metaEl = document.createElement('p');
      metaEl.className = 'file-meta';
      metaEl.textContent = metaText;

      info.append(nameEl, metaEl);

      const actions = document.createElement('div');
      actions.className = 'item-actions';

      const previewBtn = document.createElement('button');
      previewBtn.type = 'button';
      previewBtn.className = 'btn btn-icon btn-icon-preview';
      previewBtn.title = 'Visualizar PDF';
      previewBtn.setAttribute('aria-label', `Visualizar ${item.name}`);
      previewBtn.disabled = isMerging;
      previewBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
          <circle cx="12" cy="12" r="3"></circle>
        </svg>
      `;
      previewBtn.addEventListener('click', () => {
        openPreview(item.bytes, item.name, metaText);
      });

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'btn btn-icon';
      upBtn.textContent = '↑';
      upBtn.title = 'Mover para cima';
      upBtn.setAttribute('aria-label', `Mover ${item.name} para cima`);
      upBtn.disabled = index === 0 || isMerging;
      upBtn.addEventListener('click', () => {
        pdfItems = reorderItems(pdfItems, index, index - 1);
        renderList();
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'btn btn-icon';
      downBtn.textContent = '↓';
      downBtn.title = 'Mover para baixo';
      downBtn.setAttribute('aria-label', `Mover ${item.name} para baixo`);
      downBtn.disabled = index === pdfItems.length - 1 || isMerging;
      downBtn.addEventListener('click', () => {
        pdfItems = reorderItems(pdfItems, index, index + 1);
        renderList();
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn btn-icon btn-icon-remove';
      removeBtn.textContent = '×';
      removeBtn.title = 'Remover arquivo';
      removeBtn.setAttribute('aria-label', `Remover ${item.name}`);
      removeBtn.disabled = isMerging;
      removeBtn.addEventListener('click', () => {
        pdfItems = pdfItems.filter((entry) => entry.id !== item.id);
        renderList();
        if (pdfItems.length === 0) {
          setStatus('', 'info');
        }
      });

      actions.append(previewBtn, upBtn, downBtn, removeBtn);
      li.append(handle, orderBadge, info, actions);

      li.addEventListener('dragstart', (event) => {
        if (isMerging) {
          event.preventDefault();
          return;
        }
        draggedIndex = index;
        li.classList.add('is-dragging');
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', String(index));
        }
      });

      li.addEventListener('dragover', (event) => {
        if (draggedIndex === null || draggedIndex === index) {
          return;
        }
        event.preventDefault();
        if (event.dataTransfer) {
          event.dataTransfer.dropEffect = 'move';
        }
        clearDropIndicators();
        const rect = li.getBoundingClientRect();
        const isAfter = event.clientY - rect.top > rect.height / 2;
        li.classList.add(isAfter ? 'drop-after' : 'drop-before');
      });

      li.addEventListener('dragleave', () => {
        li.classList.remove('drop-before', 'drop-after');
      });

      li.addEventListener('drop', (event) => {
        if (draggedIndex === null) {
          return;
        }
        event.preventDefault();
        const rect = li.getBoundingClientRect();
        const isAfter = event.clientY - rect.top > rect.height / 2;
        let targetIndex = isAfter ? index + 1 : index;
        if (draggedIndex < targetIndex) {
          targetIndex -= 1;
        }
        clearDropIndicators();
        if (targetIndex !== draggedIndex) {
          pdfItems = reorderItems(pdfItems, draggedIndex, targetIndex);
        }
        draggedIndex = null;
        renderList();
      });

      li.addEventListener('dragend', () => {
        draggedIndex = null;
        clearDropIndicators();
        li.classList.remove('is-dragging');
      });

      pdfList.append(li);
    });
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) {
      return;
    }

    if (!window.PDFLib) {
      setStatus('Erro ao carregar a biblioteca PDF local. Recarregue a página.', 'error');
      return;
    }

    setStatus(`Lendo ${pluralize(files.length, 'arquivo', 'arquivos')}...`, 'info');

    const errors = [];
    let addedCount = 0;

    for (const file of files) {
      if (!isPdfCandidate(file)) {
        errors.push(`"${file.name}" não é um arquivo PDF.`);
        continue;
      }

      try {
        const bytes = await fileToUint8Array(file);
        const inspection = await inspectPdf(bytes, window.PDFLib);

        if (inspection.error) {
          errors.push(`"${file.name}": ${inspection.error}`);
          continue;
        }

        pdfItems.push({
          id: `pdf-${nextId++}`,
          name: file.name,
          size: file.size,
          pageCount: inspection.pageCount,
          bytes,
        });
        addedCount += 1;
      } catch {
        errors.push(`"${file.name}": falha ao ler o arquivo.`);
      }
    }

    renderList();

    if (errors.length > 0 && addedCount === 0) {
      setStatus(errors.join(' '), 'error');
    } else if (errors.length > 0) {
      setStatus(
        `${pluralize(addedCount, 'arquivo adicionado', 'arquivos adicionados')}. Avisos: ${errors.join(' ')}`,
        'error'
      );
    } else if (addedCount > 0) {
      setStatus(
        `${pluralize(addedCount, 'PDF adicionado', 'PDFs adicionados')} com sucesso.`,
        'success'
      );
    }
  }

  dropzone.addEventListener('click', () => {
    if (!isMerging) {
      fileInput.click();
    }
  });

  dropzone.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && !isMerging) {
      event.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener('change', async () => {
    await handleFiles(fileInput.files);
    fileInput.value = '';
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
    if (draggedIndex !== null) {
      return;
    }
    await handleFiles(event.dataTransfer?.files);
  });

  sortAzBtn.addEventListener('click', () => {
    pdfItems = [...pdfItems].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' })
    );
    renderList();
  });

  sortZaBtn.addEventListener('click', () => {
    pdfItems = [...pdfItems].sort((a, b) =>
      b.name.localeCompare(a.name, 'pt-BR', { numeric: true, sensitivity: 'base' })
    );
    renderList();
  });

  reverseBtn.addEventListener('click', () => {
    pdfItems = [...pdfItems].reverse();
    renderList();
  });

  clearBtn.addEventListener('click', () => {
    pdfItems = [];
    renderList();
    setStatus('Lista limpa.', 'info');
  });

  mergeBtn.addEventListener('click', async () => {
    if (pdfItems.length === 0 || isMerging) {
      return;
    }

    isMerging = true;
    mergeBtnLabel.textContent = 'Unindo PDFs...';
    renderList();
    setStatus('Gerando PDF unificado no navegador...', 'info');

    try {
      const mergedBytes = await mergePdfs(pdfItems, window.PDFLib);
      const filename = sanitizeOutputFilename(outputFilenameInput.value);
      triggerDownload(mergedBytes, filename);
      setStatus(
        `PDF "${filename}" gerado com sucesso (${pluralize(pdfItems.length, 'arquivo unido', 'arquivos unidos')}).`,
        'success'
      );
    } catch (err) {
      setStatus(err?.message || 'Ocorreu um erro ao juntar os PDFs.', 'error');
    } finally {
      isMerging = false;
      mergeBtnLabel.textContent = 'Juntar PDFs e Baixar';
      renderList();
    }
  });
}
