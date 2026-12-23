# Contexto do Projeto — Resenhax (WE: Call ERA)

Documento de referência rápida com tudo o que foi implementado, empacotado, publicado e validado na retomada do projeto a partir de `0749c54`.

---

## 1. Repositório e Ambiente

- **Pasta local:** `C:\Users\Usuário\Desktop\Resenhax\WE-Call-ERA`
- **Remoto GitHub:** https://github.com/williamFRZ/WE-Call-ERA.git (branch `main`)
- **Versão atual (`package.json`):** `0.3.1`
- **Dependências instaladas:** `npm.cmd ci` concluído (`node_modules/` populado, inclusive `electron` e `livekit-server.exe` em `bin/`).

---

## 2. Histórico de Commits desta Etapa

| Commit | Mensagem | Resumo |
|---|---|---|
| `3909323` | `add 4 avatar presets (Davy Jones, Clovis, Vinicius Silva, Raulzito)` | +4 avatares (`-22` a `-25`), `tests/gallery.mjs` dinâmico (`presets.length`) e `README.md` (33). |
| `171ba25` | `adição do tema frutiger aero` | Redesign completo da UI em estilo Frutiger Aero (claro/escuro) + transição em degradê de cima para baixo (2s). |
| `9e242d0` | `adição de 14 novos avatares na coleção` | +14 avatares (`-26` a `-39`) e `README.md` (47). |
| `2146503` | `novos personagens` | +10 avatares (`-40` a `-49`) com recorte 1:1 sem distorção e `README.md` (57). |

---

## 3. Interface Frutiger Aero e Dark Mode (2s)

Mantendo a disposição de painéis estilo Discord (barra lateral de canais/salas de voz, área central de chat/chamada e lista de membros à direita):

- **Gerenciamento de tema (`src/theme.js`):**
  - Estado persistido em `localStorage` (`resenhax-theme`), padrão `light`, aplicado em `document.documentElement.dataset.theme` (`light` / `dark`) e `<meta name="theme-color">`.
  - `toggleTheme()` usa `document.startViewTransition(...)` + `flushSync(...)` (com fallback direto caso a API não exista) e cancela transições anteriores em andamento (`skipTransition()`).
- **Transição em degradê vertical de 2 segundos (`src/style.css`):**
  - `::view-transition-old(root)` permanece estático por baixo (`animation: none; z-index: 1`).
  - `::view-transition-new(root)` aplica `mask-image` linear vertical (`mask-size: 100% 300%`) animada por `@keyframes aero-theme-sweep` durante `2s` (`ease-in-out`), revelando o novo tema de cima para baixo.
- **Componentes e fundo atmosférico (`src/common.jsx`, `src/main.jsx`, `src/Profile.jsx`, `index.html`):**
  - `<AeroBackdrop />`: fundo limpo com gradiente atmosférico (céu/água/folhagem no modo claro; noite/aurora no modo escuro), brilho solar/aurora, orbes translúcidos e curvas suaves em SVG.
  - `<ThemeToggle />`: botão de alternância na barra superior da sala (`.top .right`) e no canto superior direito da tela de login (`.login-form`).
- **Estilos (`src/style.css`, `src/shell.css`, `src/chat.css`):**
  - Painéis translúcidos com `backdrop-filter: blur(...) saturate(...)`, bordas biseladas, divisórias aquosas e botões em gel brilhante estilo anos 2000/2010.

---

## 4. Coleção de Avatares (Total: 63 em `public/avatars/`)

Todos os arquivos foram convertidos para **PNG 512×512** e registrados em `server/avatar-presets.mjs`:

- **Base anterior (`0` a `8` e `-2` a `-21`):** 29 avatares originais.
- **Lote 1 (`-22` a `-25`):** Davy Jones, Clovis, Vinicius Silva, Raulzito.
- **Lote 2 (`-26` a `-39`):** Leozin React, John Leivas, Fit Girl, Raluca, Diggo, Pisca, Quem Gozou Isto, Renan Play, MW Informática, Boto BC, Vitor e Leo, Paitroll, Sr Wilson, Ana Tarouco.
- **Lote 3 (`-40` a `-49`):** Yoseba Jartangas, Charlie K., CR7, Assoprapicas, Luis Sosia, Pete Magrela, Damiani, ID Postada, Adolf Rifler Baiano, Vito Polaroid *(imagens não quadradas foram recortadas em 1:1 antes de redimensionar)*.
- **Lote 4 (`-50` a `-55`):** Triz, Tucano, Djonga, Peruano, Chilling at the Tikki e Gorila. As imagens foram recortadas em 1:1 antes de redimensionar.

---

## 5. Build, Executável e Release no GitHub

- **Release publicado:** https://github.com/williamFRZ/WE-Call-ERA/releases/tag/v0.3.0
  - **Tag:** `v0.3.0` (apontando para o commit `9e242d0`).
  - **Assets no GitHub:**
    - `Resenhax-Windows-x64.zip` (`206.808.440` bytes) — https://github.com/williamFRZ/WE-Call-ERA/releases/download/v0.3.0/Resenhax-Windows-x64.zip
    - `Resenhax-Windows-x64.zip.sha256` (`91` bytes) — https://github.com/williamFRZ/WE-Call-ERA/releases/download/v0.3.0/Resenhax-Windows-x64.zip.sha256
- **Build local gerado:** `release/Resenhax-1798005746467/Resenhax.exe` (`250.922.496` bytes) e `release/Resenhax-1798005746467-Windows-x64.zip`.

> O pacote de teste da [v0.3.1](https://github.com/williamFRZ/WE-Call-ERA/releases/tag/v0.3.1) inclui os lotes 3 e 4, com **63 avatares**. O pacote anterior da `v0.3.0`, gerado no commit `9e242d0`, contém **47 avatares** e o tema Frutiger Aero.

---

## 6. Verificações Realizadas

- `npm.cmd test`: **9/9** testes unitários passando após as alterações.
- `npm.cmd run build`: build Vite (`dist/`) concluído sem erros.
- `node tests/desktop.mjs` com `BRASA_TEST_EXE` apontando para o `Resenhax.exe` empacotado: janela, cadastro, mensagem, sala de voz (áudio/câmera simulados) e persistência após reabrir validados com sucesso.
- Inspeção visual no Electron (modo claro, modo escuro, seletor de avatares e quadro intermediário da transição de 2s): concluída sem erros no console (`ERRORS: []`).
- Na atualização com 63 avatares, `node tests/gallery.mjs` passou com o Chromium disponível na máquina. O teste conferiu as 63 imagens de 512 × 512, a seleção de Gorila e a persistência após recarregar.

---

## 7. Próximos Passos Sugeridos

1. Realizar os primeiros testes reais entre amigos pelo **Radmin VPN** (seguir `docs/RADMIN.md`).
2. Coletar o retorno dos testes da v0.3.1 com a coleção de 63 avatares.
