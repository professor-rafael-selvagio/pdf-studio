# Ferramentas PDF

Suíte minimalista **100% client-side** para manipular arquivos PDF diretamente no navegador, sem envio de arquivos para servidores externos.

**Acesse online:** [https://professor-rafael-selvagio.github.io/juntar-pdf/](https://professor-rafael-selvagio.github.io/juntar-pdf/)

## Ferramentas disponíveis

1. **Juntar** (`#juntar`): combine múltiplos PDFs na ordem desejada (drag-and-drop, `↑`/`↓`, `A→Z`, `Z→A`, `Inverter`), com visualização integrada e nome personalizado.
2. **Dividir** (`#dividir`): extraia intervalos específicos (`1-3, 5`) em um novo PDF ou separe cada página em um PDF individual empacotado em `.zip`.
3. **Organizar** (`#organizar`): visualize miniaturas das páginas para reordenar, girar (`90°`) ou remover/restaurar páginas.
4. **Img → PDF** (`#img-para-pdf`): converta múltiplas imagens (`PNG`, `JPEG`, `WebP`) em um único PDF (A4, Carta ou ajustado à imagem).
5. **PDF → Img** (`#pdf-para-img`): renderize páginas de um PDF em imagens `PNG` ou `JPEG` com download individual ou em `.zip`.
6. **Texto → PDF** (`#texto-para-pdf`): gere um PDF A4 paginado a partir de texto simples ou Markdown básico (`#`, `##`, `-`, `*`).
7. **Marca d'água** (`#marca-dagua`): aplique texto diagonal ou personalizado com controle de tamanho, cor, ângulo e opacidade em todas as páginas.
8. **Numerar** (`#numerar`): adicione numeração de páginas, cabeçalho e rodapé com posicionamento configurável.
9. **Assinar** (`#assinar`): desenhe uma assinatura no canvas ou envie um PNG transparente e posicione no PDF.
10. **Metadados** (`#metadados`): leia e edite título, autor, assunto, palavras-chave e criador do documento PDF.
11. **Extrair texto** (`#extrair-texto`): extraia texto página a página em texto puro ou Markdown, com cópia e download.
12. **Recortar** (`#recortar`): ajuste margens de corte em milímetros (`Topo`, `Direita`, `Baixo`, `Esquerda`) para todas as páginas ou intervalos.
13. **Comprimir** (`#comprimir`): reduza o tamanho de PDFs rasterizando páginas em JPEG com qualidade configurável e comparativo de tamanho.

## Uso local

Por utilizar módulos ES (`<script type="module">`) e Web Worker local do PDF.js, sirva a pasta por um servidor HTTP local:

```bash
cd /Users/rafael.selvagio/Projetos/MyApps/SoftwaresIA/juntar-pdf
python3 -m http.server 8080
```

Depois abra `http://localhost:8080` no navegador.

## Testes automatizados

A suíte de testes usa o runner nativo do Node.js (`node:test`) com `vendor/pdf-lib.min.js`:

```bash
node --test tests/merge.test.mjs tests/tools.test.mjs
```

## Autoria

Desenvolvido por **Prof. Esp. Rafael de Sena Selvagio**

- GitHub: [professor-rafael-selvagio](https://github.com/professor-rafael-selvagio)
- LinkedIn: [/in/rafaelselvagio](https://www.linkedin.com/in/rafaelselvagio/)
