import { initPreviewModal, setStatus } from './uiHelpers.js';
import { initMergeTool } from './tools/mergeTool.js';
import { initCropTool, initOrganizeTool, initSplitTool } from './tools/pageTools.js';
import {
  initCompressTool,
  initExtractTextTool,
  initImagesToPdfTool,
  initPdfToImagesTool,
  initTextToPdfTool,
} from './tools/convertTools.js';
import {
  initMetadataTool,
  initNumberingTool,
  initSignTool,
  initWatermarkTool,
} from './tools/finishTools.js';

if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
}

initPreviewModal();

const TOOL_INITIALIZERS = {
  juntar: initMergeTool,
  dividir: initSplitTool,
  organizar: initOrganizeTool,
  'img-para-pdf': initImagesToPdfTool,
  'pdf-para-img': initPdfToImagesTool,
  'texto-para-pdf': initTextToPdfTool,
  'marca-dagua': initWatermarkTool,
  numerar: initNumberingTool,
  assinar: initSignTool,
  metadados: initMetadataTool,
  'extrair-texto': initExtractTextTool,
  recortar: initCropTool,
  comprimir: initCompressTool,
};

const navButtons = Array.from(document.querySelectorAll('.tool-nav .tool-pill[data-tool]'));
const panels = new Map(
  Object.keys(TOOL_INITIALIZERS).map((toolId) => [
    toolId,
    document.getElementById(`panel-${toolId}`),
  ])
);

const themeToggleBtn = document.getElementById('theme-toggle');
const sidebarNav = document.getElementById('sidebar-nav');
const sidebarBackdrop = document.getElementById('sidebar-backdrop');
const mobileNavToggle = document.getElementById('mobile-nav-toggle');
const mobileNavClose = document.getElementById('mobile-nav-close');

function setTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  try {
    localStorage.setItem('pdf-studio-theme', next);
  } catch {
    // Ignore storage restriction
  }
  if (themeToggleBtn) {
    const label = themeToggleBtn.querySelector('.theme-label');
    if (label) {
      label.textContent = next === 'dark' ? 'Claro' : 'Escuro';
    }
    themeToggleBtn.setAttribute(
      'aria-label',
      next === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro'
    );
  }
}

setTheme(document.documentElement.getAttribute('data-theme') || 'light');

if (themeToggleBtn) {
  themeToggleBtn.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    setTheme(current === 'dark' ? 'light' : 'dark');
  });
}

function openMobileNav() {
  if (!sidebarNav || !sidebarBackdrop) return;
  sidebarNav.classList.add('is-open');
  sidebarBackdrop.hidden = false;
  if (mobileNavToggle) {
    mobileNavToggle.setAttribute('aria-expanded', 'true');
  }
}

function closeMobileNav() {
  if (!sidebarNav || !sidebarBackdrop) return;
  sidebarNav.classList.remove('is-open');
  sidebarBackdrop.hidden = true;
  if (mobileNavToggle) {
    mobileNavToggle.setAttribute('aria-expanded', 'false');
  }
}

if (mobileNavToggle) {
  mobileNavToggle.addEventListener('click', () => {
    if (sidebarNav?.classList.contains('is-open')) {
      closeMobileNav();
    } else {
      openMobileNav();
    }
  });
}

if (mobileNavClose) {
  mobileNavClose.addEventListener('click', closeMobileNav);
}

if (sidebarBackdrop) {
  sidebarBackdrop.addEventListener('click', closeMobileNav);
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && sidebarNav?.classList.contains('is-open')) {
    closeMobileNav();
  }
});

for (const [toolId, initFn] of Object.entries(TOOL_INITIALIZERS)) {
  const panelEl = panels.get(toolId);
  if (panelEl) {
    initFn(panelEl);
  }
}

function activateTool(toolId, { updateHash = true } = {}) {
  const targetId = TOOL_INITIALIZERS[toolId] ? toolId : 'juntar';

  for (const btn of navButtons) {
    const isSelected = btn.dataset.tool === targetId;
    btn.classList.toggle('is-active', isSelected);
    btn.setAttribute('aria-pressed', String(isSelected));
  }

  for (const [id, panelEl] of panels.entries()) {
    if (panelEl) {
      panelEl.hidden = id !== targetId;
    }
  }

  setStatus('', 'info');
  closeMobileNav();

  if (updateHash && window.location.hash !== `#${targetId}`) {
    history.replaceState(null, '', `#${targetId}`);
  }
}

for (const btn of navButtons) {
  btn.addEventListener('click', () => {
    activateTool(btn.dataset.tool);
  });
}

window.addEventListener('hashchange', () => {
  const hashTool = window.location.hash.replace(/^#/, '');
  if (hashTool && TOOL_INITIALIZERS[hashTool]) {
    activateTool(hashTool, { updateHash: false });
  }
});

const initialHash = window.location.hash.replace(/^#/, '');
if (initialHash && TOOL_INITIALIZERS[initialHash]) {
  activateTool(initialHash, { updateHash: false });
} else {
  activateTool('juntar', { updateHash: false });
}
