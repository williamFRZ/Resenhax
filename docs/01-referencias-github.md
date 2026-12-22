# Dez projetos do GitHub para um chat privado de jogos

**Pesquisa de 22 de dezembro de 2026** · Aplicativo para computador, com mensagens, voz, câmera, login e foto de perfil editável.

Eu começaria pelo **Sharkord** para organizar os canais, pelo **Atrium** para cuidar das contas e fotos e pelo **Haven** para experimentar chamadas diretas entre amigos. Os três permitem estudar essas partes sem precisar adotar uma plataforma inteira.

## Ranking por utilidade para o projeto

A prioridade foi encontrar aplicativos para grupos fechados, com código de cliente e servidor disponível, canais de texto e voz, vídeo e perfil editável. Para ordenar os dez, considerei a simplicidade de manter uma única comunidade, a qualidade dos exemplos de código e a utilidade de cada um durante uma partida. Consultei o GitHub, as versões publicadas e os arquivos citados. A avaliação é documental, sem testes de desempenho ou auditoria de segurança.

| Posição | Projeto | O que vale estudar | Voz e vídeo | Versão publicada em 2026 | Licença principal |
|---:|---|---|---|---|---|
| 1 | [Sharkord](https://github.com/Sharkord/sharkord) | Canais, convites e áudio na mesma instalação | mediasoup integrado | [v0.0.35](https://github.com/Sharkord/sharkord/releases/tag/v0.0.35) · 20/12 | [MIT](https://github.com/Sharkord/sharkord/blob/f7f14495ec001dfac3bfca2c7d6ec77bbc014ae5/LICENSE) |
| 2 | [Atrium](https://github.com/atriumchat/atrium) | Acesso só por convite e troca de foto | LiveKit + TURN | [v0.10.8](https://github.com/atriumchat/atrium/releases/tag/v0.10.8) · 28/11 | [AGPL-3.0](https://github.com/atriumchat/atrium/blob/ecf37f97e2c8b6e845f27cb478527a6e66a7ef61/LICENSE) |
| 3 | [Haven](https://github.com/ancsemi/Haven) | Chamadas diretas em grupos pequenos | P2P e retransmissão opcional | [v4.32.1](https://github.com/ancsemi/Haven/releases/tag/v4.32.1) · 22/12 | [AGPL-3.0](https://github.com/ancsemi/Haven/blob/bb59adddf55b95e353414c08619164f98e2d06a6/LICENSE) |
| 4 | [Backspace](https://github.com/TheZwiss/backspace) | Atalhos com o jogo em primeiro plano | LiveKit | [v1.12.0](https://github.com/TheZwiss/backspace/releases/tag/v1.12.0) · 25/11 | [AGPL-3.0 ou comercial](https://github.com/TheZwiss/backspace/blob/c3290e3c8c1077dbaefc71d215113406096eaafe/README.md#license) |
| 5 | [Fluxer](https://github.com/fluxerapp/fluxer) | Permissões separadas para câmera, tela e voz | LiveKit | [2026.1222.183518](https://github.com/fluxerapp/fluxer/releases/tag/fluxer-release%402026.1222.183518) · 22/12 | [AGPL-3.0+](https://github.com/fluxerapp/fluxer/blob/f9057069a7fc18449897330e568a32d69836ebdb/LICENSE) |
| 6 | [pqp](https://github.com/rafaelcg/pqp) | Escolha da conexão conforme a sala | P2P ou LiveKit | [v0.2.15](https://github.com/rafaelcg/pqp/releases/tag/v0.2.15) · 14/12 | [AGPL-3.0](https://github.com/rafaelcg/pqp/blob/0c376b7c79393e13d3a5080c58f3c1a481cb3b0a/LICENSE) |
| 7 | [Outpost](https://github.com/blindrun/outpost-chat) | Controle de entrada em cada sala de voz | LiveKit | [v0.6.4](https://github.com/blindrun/outpost-chat/releases/tag/v0.6.4) · 18/08 | [MIT](https://github.com/blindrun/outpost-chat/blob/7ec7e083c8922d0fc6705cd0d1c56d3c7c86c849/LICENSE) |
| 8 | [Kallisti](https://github.com/kallisti-chat/kallisti) | Voz compatível com Mumble e câmera opcional | Mumble + vídeo separado | [v0.15.0](https://github.com/kallisti-chat/kallisti/releases/tag/v0.15.0) · 23/11 | [Unlicense](https://github.com/kallisti-chat/kallisti/blob/c52d1c80e15e38c6c28e8d96c4356aef4c663026/LICENSE) |
| 9 | [Stoat](https://github.com/stoatchat/for-web) | Edição de perfil e organização do cliente | LiveKit | [v0.19.1](https://github.com/stoatchat/for-web/releases/tag/stoat-for-web-v0.19.1) · 17/12 | [AGPL-3.0](https://github.com/stoatchat/for-web/blob/8f400ba501310da07490645d85a2e4bc6fede89a/LICENSE) |
| 10 | [Element](https://github.com/element-hq/element-web) | Sincronização do perfil e chamadas em equipe | MatrixRTC + LiveKit | [v1.12.38](https://github.com/element-hq/element-web/releases/tag/v1.12.38) · 17/12 | [AGPL-3.0+, GPL-3.0+ ou comercial](https://github.com/element-hq/element-web/blob/f77f44d6c558d14652a2c9db64b40ee3e44c893a/README.md#copyright--license) |

As versões indicam atividade pública até a data da pesquisa. Os links de código apontam para as revisões consultadas, que podem incluir mudanças posteriores à versão publicada. Em projetos com vários repositórios, a licença da tabela se refere ao repositório vinculado. O sinal “+” inclui versões posteriores da licença.

## Como escolher a conexão da chamada

Em uma **chamada direta (P2P)**, cada participante envia seus próprios fluxos aos demais. Em uma sala com quatro câmeras, cada pessoa pode precisar enviar três cópias do vídeo. Uma [**SFU**](https://docs.livekit.io/reference/internals/livekit-sfu/) recebe os fluxos de áudio e vídeo e os encaminha aos demais participantes. Esse servidor pode reduzir o volume de dados enviados por quem joga, em troca de mais tráfego na nuvem.

Para decidir entre esses modelos, eu testaria o mesmo jogo com duas pessoas em voz e depois com quatro pessoas usando câmera ou compartilhamento de tela. Compararia cortes de áudio, atraso e uso da conexão de envio. Também testaria alguém em outra rede. Quando o roteador ou firewall impede uma conexão direta, o [TURN pode retransmitir a mídia](https://developer.mozilla.org/en-US/docs/Glossary/TURN), o que também consome tráfego no servidor.

## Onde começar a leitura do código

### 1. Sharkord

O projeto combina React e [Electron](https://github.com/Sharkord/sharkord/blob/f7f14495ec001dfac3bfca2c7d6ec77bbc014ae5/apps/desktop/package.json) com Bun, tRPC e [SQLite](https://github.com/Sharkord/sharkord/blob/f7f14495ec001dfac3bfca2c7d6ec77bbc014ae5/apps/server/package.json). O [servidor de voz](https://github.com/Sharkord/sharkord/blob/f7f14495ec001dfac3bfca2c7d6ec77bbc014ae5/apps/server/src/runtimes/voice.ts) integra o mediasoup para encaminhar microfone, câmera e tela. A interface agrupa canais por categoria, mostra quem está na chamada e permite limitar o número de usos de um convite.

Veja como o [servidor valida o convite durante o cadastro](https://github.com/Sharkord/sharkord/blob/f7f14495ec001dfac3bfca2c7d6ec77bbc014ae5/apps/server/src/http/login.ts#L145-L174). Depois, compare a [tela de perfil](https://github.com/Sharkord/sharkord/blob/f7f14495ec001dfac3bfca2c7d6ec77bbc014ae5/apps/client/src/components/server-screens/user-settings/profile/index.tsx) com a [permissão para trocar ou remover a foto](https://github.com/Sharkord/sharkord/blob/f7f14495ec001dfac3bfca2c7d6ec77bbc014ae5/apps/server/src/routers/users/change-avatar.ts). O projeto ainda se declara em fase alfa. Mudanças incompatíveis podem ocorrer.

### 2. Atrium

O [cliente desktop](https://github.com/atriumchat/atrium/blob/ecf37f97e2c8b6e845f27cb478527a6e66a7ef61/docs/adr/001-client-architecture.md) usa Electron para abrir a mesma interface React do navegador. FastAPI e SQLite mantêm contas e mensagens. LiveKit e TURN atendem às chamadas. O cadastro funciona por convite e há um [atalho para falar mesmo fora da janela](https://github.com/atriumchat/atrium/blob/ecf37f97e2c8b6e845f27cb478527a6e66a7ef61/desktop/main.js#L853-L873).

É a melhor referência para a foto. Após o [login](https://github.com/atriumchat/atrium/blob/ecf37f97e2c8b6e845f27cb478527a6e66a7ef61/server/atrium/users.py#L301-L318), o servidor [corrige a orientação, recorta e converte a foto em WebP](https://github.com/atriumchat/atrium/blob/ecf37f97e2c8b6e845f27cb478527a6e66a7ef61/server/atrium/uploads.py#L70-L79). A [rota de edição do avatar](https://github.com/atriumchat/atrium/blob/ecf37f97e2c8b6e845f27cb478527a6e66a7ef61/server/atrium/users.py#L720-L761) dá um novo nome ao arquivo para evitar que o navegador reutilize a foto antiga. Depois, avisa os demais clientes. A instalação exige configurar LiveKit e Caddy, além da aplicação.

### 3. Haven

O [cliente Electron em fase beta](https://github.com/ancsemi/Haven-Desktop) permite trocar o dispositivo de áudio durante a chamada e compartilhar o som de um aplicativo. O [servidor usa Node.js e SQLite](https://github.com/ancsemi/Haven/blob/bb59adddf55b95e353414c08619164f98e2d06a6/docs/hardware.md). Voz, câmera e tela podem seguir diretamente entre os participantes. O projeto também oferece retransmissão opcional para voz.

Estude a [autenticação por senha](https://github.com/ancsemi/Haven/blob/bb59adddf55b95e353414c08619164f98e2d06a6/src/auth.js), o [editor com prévia e recorte](https://github.com/ancsemi/Haven/blob/bb59adddf55b95e353414c08619164f98e2d06a6/public/js/modules/app-avatar-editor.js) e a [gravação no perfil](https://github.com/ancsemi/Haven/blob/bb59adddf55b95e353414c08619164f98e2d06a6/src/routes/profile.js). A chamada direta merece teste em conexões domésticas com pouco upload, especialmente quando várias câmeras estão ligadas.

### 4. Backspace

React, Electron, Fastify, SQLite e LiveKit atendem a canais, conversas diretas e vídeo. O ponto mais útil para jogar é o [gerenciador de atalhos globais](https://github.com/TheZwiss/backspace/blob/c3290e3c8c1077dbaefc71d215113406096eaafe/packages/desktop/src/keybindManager.ts). Os [testes dos atalhos](https://github.com/TheZwiss/backspace/blob/c3290e3c8c1077dbaefc71d215113406096eaafe/packages/desktop/src/keybindManager.test.ts) cobrem a reabertura do app e a recuperação do foco da janela.

O código separa a [autenticação](https://github.com/TheZwiss/backspace/blob/c3290e3c8c1077dbaefc71d215113406096eaafe/packages/server/src/routes/auth.ts) da [edição de perfil e foto](https://github.com/TheZwiss/backspace/blob/c3290e3c8c1077dbaefc71d215113406096eaafe/packages/server/src/routes/users.ts#L221-L291). A federação entre comunidades acrescenta complexidade e pode ficar fora da primeira versão.

### 5. Fluxer

O cliente usa React, TypeScript e [Electron](https://github.com/fluxerapp/fluxer/blob/f9057069a7fc18449897330e568a32d69836ebdb/fluxer_desktop/package.json). A [integração com LiveKit](https://github.com/fluxerapp/fluxer/blob/f9057069a7fc18449897330e568a32d69836ebdb/fluxer_api/src/api/infrastructure/LiveKitService.ts#L40-L82) distingue quem pode falar, ligar a câmera ou transmitir a tela. Essa separação permite que um convidado apenas assista à partida, por exemplo.

Observe os [testes de login e sessão](https://github.com/fluxerapp/fluxer/blob/f9057069a7fc18449897330e568a32d69836ebdb/fluxer_api/src/api/auth/tests/LoginAndSessions.test.ts) e o [seletor de avatar com recorte](https://github.com/fluxerapp/fluxer/blob/f9057069a7fc18449897330e568a32d69836ebdb/fluxer_app/src/features/user/components/modals/tabs/my_profile_tab/AvatarUploader.tsx). O repositório inclui vários serviços e módulos administrativos. Para um grupo de amigos, vale concentrar a leitura nesses arquivos. As ilustrações têm [licença própria](https://github.com/fluxerapp/fluxer#security-and-licence).

### 6. pqp

A [arquitetura](https://github.com/rafaelcg/pqp/blob/0c376b7c79393e13d3a5080c58f3c1a481cb3b0a/ARCHITECTURE.md) combina React, Electron, Node.js e PostgreSQL. A [política de conexão](https://github.com/rafaelcg/pqp/blob/0c376b7c79393e13d3a5080c58f3c1a481cb3b0a/server/src/voice/transport-policy.ts) escolhe entre uma chamada direta e o LiveKit. Conforme a sala cresce, o servidor pode encaminhar a chamada para uma SFU, se configurada. Os limites são decisões desse produto.

O [login de produção](https://github.com/rafaelcg/pqp/blob/0c376b7c79393e13d3a5080c58f3c1a481cb3b0a/README.md#L103-L116) depende do Clerk. A [troca de avatar](https://github.com/rafaelcg/pqp/blob/0c376b7c79393e13d3a5080c58f3c1a481cb3b0a/client/src/lib/avatar-upload.ts) inclui recorte e envio ao armazenamento antes de confirmar a alteração no perfil. Manter duas modalidades de chamada exige testar as duas e a transição entre elas.

### 7. Outpost

Cada instalação atende a uma comunidade. O cliente Electron se conecta ao servidor Fastify, que usa PostgreSQL, MinIO e LiveKit. Uma [rota curta para entrar em uma sala](https://github.com/blindrun/outpost-chat/blob/7ec7e083c8922d0fc6705cd0d1c56d3c7c86c849/src/routes/voice.ts#L6-L31) verifica a conta, o tipo de canal e a permissão do membro antes de emitir uma autorização limitada àquela sala.

O [login](https://github.com/blindrun/outpost-chat/blob/7ec7e083c8922d0fc6705cd0d1c56d3c7c86c849/src/routes/auth.ts#L33-L40) aceita usuário ou e-mail. A [foto do perfil](https://github.com/blindrun/outpost-chat/blob/7ec7e083c8922d0fc6705cd0d1c56d3c7c86c849/src/routes/uploads.ts#L17-L61) usa uma URL de arquivo que a aplicação descreve como pública. Para nosso grupo privado, prefiro a verificação de acesso do Atrium também na leitura da foto.

### 8. Kallisti

A interface Svelte roda em Tauri. O servidor em Go integra voz pelo protocolo Mumble e usa um [módulo separado para câmera e tela](https://github.com/kallisti-chat/kallisti/blob/c52d1c80e15e38c6c28e8d96c4356aef4c663026/server/internal/stream/hub.go#L1-L31). Cada pessoa escolhe quais transmissões assistir. O cliente Mumble convencional fica sem a imagem da transmissão.

Há [login com conta ou acesso como visitante](https://github.com/kallisti-chat/kallisti/blob/c52d1c80e15e38c6c28e8d96c4356aef4c663026/apps/web/src/components/Login.svelte) e um [seletor de foto](https://github.com/kallisti-chat/kallisti/blob/c52d1c80e15e38c6c28e8d96c4356aef4c663026/apps/web/src/components/ProfilePicture.svelte) que [recorta e reduz a imagem](https://github.com/kallisti-chat/kallisti/blob/c52d1c80e15e38c6c28e8d96c4356aef4c663026/apps/web/src/lib/avatarEncode.ts) antes do envio. É a referência mais útil se quisermos avaliar Tauri ou compatibilidade com Mumble.

### 9. Stoat

O cliente SolidJS tem um [aplicativo desktop](https://github.com/stoatchat/for-desktop). O [servidor em Rust](https://github.com/stoatchat/stoatchat) separa API, eventos em tempo real e arquivos. A [instalação própria](https://github.com/stoatchat/self-hosted) inclui LiveKit e exige administrar vários serviços. O guia documenta uma limitação de resolução que pode desconectar quem transmite vídeo.

O [login por e-mail e senha](https://github.com/stoatchat/for-web/blob/8f400ba501310da07490645d85a2e4bc6fede89a/packages/client/components/auth/src/flows/FlowLogin.tsx#L19-L36) e o [editor de perfil](https://github.com/stoatchat/for-web/blob/8f400ba501310da07490645d85a2e4bc6fede89a/packages/client/components/app/interface/settings/user/profile/UserProfileEditor.tsx#L112-L207) são exemplos pequenos. O editor distingue manter a foto, recortá-la, substituí-la e removê-la.

### 10. Element

O cliente React e Electron usa contas e salas da rede Matrix. O [Element Call](https://github.com/element-hq/element-call) integra voz e vídeo via MatrixRTC e LiveKit. O conjunto é útil para interoperabilidade, mas exige operar um servidor Matrix e a infraestrutura de chamadas.

Veja os [testes de login](https://github.com/element-hq/element-web/blob/f77f44d6c558d14652a2c9db64b40ee3e44c893a/apps/web/playwright/e2e/login/login.spec.ts) e a [edição de foto](https://github.com/element-hq/element-web/blob/f77f44d6c558d14652a2c9db64b40ee3e44c893a/apps/web/src/components/views/settings/UserProfileSettings.tsx#L155-L190). O cliente indica o progresso do envio, detecta erros e só troca o endereço da imagem após a confirmação do servidor.

## Primeiro teste com dois amigos

1. Uma pessoa cria a conta por convite e volta a entrar depois de reiniciar o aplicativo. O servidor recusa o cadastro sem convite.
2. Ela escolhe uma foto do celular, confere o enquadramento e salva. A outra pessoa vê a foto nova no chat, na lista de membros e na chamada sem precisar recarregar.
3. Ela cancela outra troca e depois envia um arquivo inválido. A foto anterior continua visível. Ao escolher um avatar ilustrado no lugar da foto, os dois veem a substituição.
4. Os dois conversam enquanto jogam, alternam entre canais de texto e usam o atalho para silenciar e reativar o microfone. Trocar de conversa mantém a ligação. Sair da sala encerra a captura de áudio e vídeo.

Esses testes são propostas para o nosso aplicativo. As referências orientam uma implementação própria, sem incorporar código, marcas ou arquivos visuais dos projetos pesquisados.
