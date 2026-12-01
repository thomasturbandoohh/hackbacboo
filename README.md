# Hackbacboo

Criar um site com login por Gmail e senha fixa, dashboard em estilo hacker verde neon com código Matrix passando no fundo, onde configuro o Token do Bot do Telegram, Chat ID do canal, API da Lynxmetrics, link da plataforma Elephabet e ID do sticker de Green. Tem um botão switch para ligar/desligar o envio automático dos sinais no Telegram para o jogo Bac Bo Live. O robô deve analisar os dados da Lynxmetrics, disparar sinais com no máximo 1 Martingale (G1), proteção no Empate (com emoji amarelo 🟡), respeitar 1 rodada de pausa para análise pós-Green, enviar sticker no Telegram ao dar Green, e dispensar edição dinâmica de mensagens para ser leve e direto.

Locked:
- Visual Identity & Aesthetic: Cyberpunk / Hacker terminal aesthetics with dark phosphor backdrop (#060907 / #0a0f0d), glowing neon green accents (#00FF66 / #10b981), interactive Matrix rain canvas animation running in background, monospace cyber typography (JetBrains Mono / Fira Code), scanlines effect and terminal HUD frames.
- Authentication: Dedicated hacker-styled login screen accepting Gmail and a master fixed password (with default admin credentials indicated for easy first access), with session stored securely.
- Dashboard Configuration Controls:
  * Telegram Bot Token input (with show/hide toggle and instant validation)
  * Telegram Channel/Group Chat ID input (e.g. -100...)
  * Lynxmetrics API Key / Endpoint URL input
  * Elephabet Affiliate/Table link input (embedded into signal CTA buttons)
  * Telegram Green Sticker File ID input (with quick selector presets like Cash/Trophy/Rocket and custom input)
  * Master Power Switch: Big illuminated neon toggle "SISTEMA ONLINE / TRANSMITINDO SINAIS" vs "SISTEMA OFFLINE"
  * Botões de Ação Imediata: "Testar Conexão Telegram" (envia mensagem de teste ao vivo no canal), "Testar API Lynxmetrics" e "Simular Sinal Bac Bo".
- Signal & Bot Logic (Bac Bo Live):
  * Jogo: Bac Bo Live (Player Azul vs Banker Vermelho)
  * Limite de Martingale: estritamente até G1 (máximo 1 gale)
  * Proteção no Empate com emoji amarelo (🟡) sempre destacado
  * Cooldown pós-Green: espera exatamente 1 rodada completa para análise antes de disparar o próximo sinal
  * Comemoração de Green: envia o sticker do Telegram via API sendSticker logo após a confirmação de Green (seco, G1 ou Empate)
  * Sem edição dinâmica: cada evento gera sua mensagem direta e limpa para economizar processamento e requisições
  * Mensagens completas no Telegram:
    1. Entrada Confirmada:
       🎯 SINAL CONFIRMADÍSSIMO | BAC BO LIVE
       👉 Entrada: 🔵 AZUL ou 🔴 VERMELHO
       🟡 Proteção no Empate (Tie)
       🔄 Máximo 1 Martingale (G1)
       🎲 [JOGAR NA ELEPHABET](link)
    2. Alerta G1 (se necessário):
       ⚠️ ATENÇÃO: ENTRANDO NO G1! Dobre a aposta e cubra o Empate 🟡
    3. Green Direto:
       ✅✅ GREEN NO BAC BO! Forrada de primeira! + Disparo do Sticker 🏆
    4. Green no G1:
       ✅ GREEN NO G1! Gestão impecável! + Disparo do Sticker 💰
    5. Empate Pago:
       🟡🟡 EMPATE CONFIRMADO! Multiplicador na conta! + Disparo do Sticker 🚀
    6. Loss:
       ❌ RED. Respeite o gerenciamento e aguarde a próxima análise.
- Terminal de Logs Hacker em Tempo Real:
  * Janela de terminal interativa com rolagem automática e logs coloridos em verde/amarelo/ciano.
  * Exibe eventos em tempo real: status da Lynxmetrics, rodadas lidas, padrão identificado, requisições do Telegram com status HTTP, disparos de stickers e contagem de assertividade (Placar do dia: Greens vs Reds e % de acerto).

Open:
- Backend & Engine: Implementação de rotas e engine no frontend/server com chamada direta à API do Telegram (usando o token configurado para testar e disparar de verdade para o canal do usuário via Telegram Bot API) e simulador/conector inteligente da Lynxmetrics com modo autônomo (polling/análise de padrões reais de Bac Bo: repetição, alternância, quebra de sequência).
- Armazenamento local / Supabase: Persistência automática das chaves de API, tokens e configurações para não perder dados ao recarregar a página.

build a real working app, not a clickable prototype; the screen and kit files show layout, content and look (a wireframe's, structure only) and are never code to copy. The screens are the moments the user designed, not the whole product. Before building, walk through each flow as its user would and design what the pictures leave out, as a product designer would for this product: the steps a flow needs to finish and how the app responds to what the user does, including the moments its users will actually run into, like waiting on something or finding nothing yet. Add nothing a user of this product would never meet, and keep an app the user wants simple, simple. Never leave a step the product's core flows need as "coming soon", unless the brief says the user chose to. Where such a step needs an outside service, build every part up to it and say in your reply what's left to connect. Fill product gaps only, never a look the design set: an added step reuses the UI kit's tokens, chrome and parts and the nearest designed screen's layout, with no new visual direction. Look at every screen's picture before writing code; design.md says which picture or sheet holds each screen. Open the UI kit's shells and parts HTML for the header, tab bar, composer and components, not only its tokens. Use each finished screen's copy exactly as design.md lists it; never invent copy for one. A wireframe under design.md's Wireframes gives structure only: build it in the design's look, as design.md says. The screens' photos are placeholders for the mockups only: replace every photo design.md lists with the user's own upload for it, else as design.md says (a photo without people re-composed with imagegen--edit_image from it as a reference, a photo of people generated from its brief and never from the photo), and ship no set photo or its URL. For a design that came with no design.md, every photo on assets.lovable.dev or images.unsplash.com is a set photo: replace it with the user's own upload for it, else a new image generated for its slot, any person in it one who doesn't exist, never from the photo or a picture showing it. Build and check each screen at the canvas it was drawn at: phone 393×764, tablet landscape 1133×744, tablet portrait 744×1133, desktop 1280×832. After building, screenshot the app at those sizes and states, compare each finished screen with its picture, and fix every visual difference you didn't choose; check a wireframe's screen against its structure, never its grey look. End your reply with "Changed from the mockups": each deliberate change and why, and "Added beyond the mockups": each step, state or interaction you built that no screen shows.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://hackbacboo.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/9e9da789-8f10-49bc-978f-d3f6ff4406a9).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## 🤖 Execução Autônoma 24/7 (Worker em Segundo Plano)

Para que o robô continue enviando sinais ao Telegram mesmo com o navegador e computador desligados, execute o script autônomo contínuo:

```sh
bun run worker
```

O worker consulta a Lynxmetrics a cada 5 segundos, detecta novos resultados de Bac Bo, aplica a lógica de Martingale G1 / Empate e dispara os sinais automaticamente ao canal do Telegram.

### Configuração em Nuvem (Render, Railway, Fly.io ou VPS):
1. Conecte este repositório no provedor de sua preferência.
2. Defina o comando de inicialização como: `bun run worker` (já pré-configurado no `Procfile`).
3. Adicione as variáveis de ambiente:
   - `SUPABASE_URL`: URL do Supabase
   - `SUPABASE_SERVICE_ROLE_KEY` (recomendado) ou `ADMIN_EMAIL` + `ADMIN_PASSWORD`
   - Opcional: `TICK_INTERVAL_MS` (padrão: `5000`)
