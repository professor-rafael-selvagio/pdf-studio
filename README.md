# Juntar PDF

Aplicativo web estático **100% client-side** para unir múltiplos arquivos PDF na ordem exata escolhida pelo usuário, diretamente no navegador, sem envio de arquivos para servidores.

**Acesse online:** [https://professor-rafael-selvagio.github.io/juntar-pdf/](https://professor-rafael-selvagio.github.io/juntar-pdf/)

## Funcionalidades

- **Upload prático:** selecione múltiplos arquivos `.pdf` por clique ou arrastando para a área de envio.
- **Visualização de PDFs:** visualize qualquer PDF enviado diretamente no navegador antes de juntar (modal integrado ou em nova aba).
- **Ordenação flexível:** reordene os arquivos arrastando pela alça (`⋮⋮`) ou usando os botões **↑** (Subir), **↓** (Descer) e **×** (Remover).
- **Ações rápidas:** organize em ordem alfabética (**A→Z**, **Z→A**), inverta a lista (**Inverter**) ou limpe tudo (**Limpar**).
- **Resumo em tempo real:** exibe a quantidade total de arquivos, páginas e o tamanho de cada PDF.
- **Nome personalizado:** escolha o nome do arquivo final (padrão `pdfs-unidos.pdf`).
- **Privacidade total:** todo o processamento ocorre localmente no navegador usando `pdf-lib`.

## Uso local

Por utilizar módulos ES (`<script type="module">`), sirva a pasta por um servidor HTTP local:

```bash
cd /Users/rafael.selvagio/Projetos/MyApps/SoftwaresIA/juntar-pdf
python3 -m http.server 8080
```

Depois abra `http://localhost:8080` no navegador.

## Testes automatizados

A suíte de testes usa o runner nativo do Node.js (`node:test`) com o `vendor/pdf-lib.min.js` real:

```bash
node --test tests/merge.test.mjs
```

## Autoria

Desenvolvido por **Prof. Esp. Rafael de Sena Selvagio**

- GitHub: [professor-rafael-selvagio](https://github.com/professor-rafael-selvagio)
- LinkedIn: [/in/rafaelselvagio](https://www.linkedin.com/in/rafaelselvagio/)
