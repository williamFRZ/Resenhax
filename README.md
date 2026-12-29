# Resenhax

Aplicativo privado de chat, voz e vídeo para Windows x64. A Turma do Resenhax usa um servidor na AWS, acessível pelo WireGuard.

## Como baixar e entrar na Turma do Resenhax

### 1. Baixe o aplicativo

Abra [Releases do Resenhax](https://github.com/williamFRZ/Resenhax/releases), escolha a versão indicada pelo administrador e baixe o arquivo `Resenhax-<versão>-Windows-x64.zip` na seção **Assets**. No Windows, clique com o botão direito no ZIP, selecione **Extrair tudo** e abra **Resenhax.exe** na pasta extraída.

### 2. Prepare seu acesso ao WireGuard

1. Baixe e instale o [WireGuard para Windows](https://www.wireguard.com/install/).
2. Abra o WireGuard, pressione **Ctrl + N** ou use **Adicionar túnel → Adicionar túnel vazio**. Nomeie o túnel **Resenhax-AWS**. O WireGuard gera as chaves automaticamente.
3. Envie ao administrador seu apelido e apenas a **Chave pública** exibida na janela. Salve o túnel. A linha `PrivateKey` fica no seu PC.
4. Quando o administrador mandar a configuração, selecione o túnel e clique em **Editar**. Mantenha o bloco `[Interface]` com a sua `PrivateKey` e acrescente o endereço e o bloco `[Peer]` que recebeu. Salve, clique em **Ativar** e confira se aparece um **Último handshake** recente.

### 3. Instale o certificado da comunidade

Use o arquivo `resenhax-aws-raiz.crt` enviado pelo administrador. Abra o arquivo e selecione **Instalar certificado → Usuário Atual → Colocar todos os certificados no repositório a seguir → Autoridades de Certificação Raiz Confiáveis**. Conclua e reabra o Resenhax.

### 4. Entre com seu convite

1. Com o túnel WireGuard ativo, abra o Resenhax. Na tela **Bem-vindos ao Resenhax**, digite seu **Apelido**, cole o **código ou o link completo do convite** no campo **Código de convite** e clique em **Entrar**.
2. Se a versão instalada ainda mostrar a escolha de host ou cliente, use **Entrar como cliente → Usar endereço ou convite** e cole o **link completo** em **Servidor ou convite**. Confirme, informe seu apelido e clique em **Entrar**.
3. Para falar com a turma, clique em uma **sala de voz** na barra lateral e confira se o microfone está ligado.

No mesmo PC, a versão com a tela **Bem-vindos ao Resenhax** recupera sua sessão e o tema ao reabrir. Ative o WireGuard antes de abrir o aplicativo.

Se a tela de entrada não abrir, confira se o WireGuard está ativo, se houve handshake e se o certificado foi instalado no mesmo usuário do Windows em que você executa o Resenhax. Para testar a conexão, abra `https://10.229.83.1` no navegador com a VPN ativa.

## Recursos do aplicativo

Abra **Amigos** na barra lateral para adicionar alguém pelo apelido. Quando a pessoa aceitar, clique em **Conversar**. As conversas diretas ficam na barra lateral e são visíveis aos dois participantes. Bloquear interrompe mensagens novas e pedidos de amizade dessa pessoa.

No chat, use `@` para sugerir um apelido, passe o cursor sobre uma mensagem para fixá-la e use **Fixadas** para consultá-la. Arraste imagens e documentos para enviar ou abra **+ → Gravar áudio** para gravar até 60 segundos. O anfitrião pode renomear os canais pelo ícone de lápis.

Em **Configurações de áudio → Transmissão**, defina a qualidade da próxima transmissão. A aba **Áudio** oferece **Pressionar para falar**. Com a opção ligada, segure Espaço enquanto o Resenhax está em foco. No Windows, o ícone da bandeja permite ocultar o aplicativo com a chamada aberta.

Na chamada, abra **DJ da chamada** no topo e clique em **Tocar arquivo**. Envie até 10 MP3 ou WAV de até 12 MB cada. A primeira faixa inicia a reprodução compartilhada e as outras entram na fila. Use os botões do player para mudar a posição, pausar ou pular. Digite `/dj ajuda` no chat para ver os comandos.

No app Windows, entre na call e abra **Fila do DJ → Adicionar link do YouTube**. Também dá para enviar um vídeo em **#música** e usar **Adicionar ao DJ da call**. Cada participante que quiser ouvir clica em **Ouvir YouTube** uma vez. Use os controles **Tocar para a sala**, **Pausar para a sala** e **Tempo da sala** para sincronizar os players oficiais. Use vídeos individuais autorizados e que permitam incorporação.

No canal **#música**, `@DJ` seguido de um link de vídeo ou playlist adiciona o endereço à fila do canal e `@DJ próxima` avança essa fila. Nas configurações da chamada, letras simples e botões do mouse podem acionar atalhos dentro do aplicativo.

Em **Configurações de áudio**, selecione o microfone e a saída da chamada. As escolhas ficam salvas no dispositivo. A saída selecionada recebe tanto o áudio dos participantes quanto o das transmissões.




O convite aceita vários amigos por 30 dias. A chamada tem volume e mute individual e volume separado por transmissão. Use o botão da transmissão para entrar em tela cheia ou dê dois cliques em uma câmera ou transmissão para colocá-la em foco. A redução de ruído fica no perfil. Os efeitos de voz e os atalhos estão em **Configurações de áudio**.


Use **Salvar figurinha** na mensagem para guardar uma figurinha de outra pessoa. Imagens e GIFs podem ser enviados pelo chat.

O checklist de implementação e os pontos que exigem teste real estão em [Prévia 0.4](docs/PREVIA-0.4.md).

## Avatares da turma

Os nomes de Pete Magrela e Damiani foram corrigidos na seleção, mantendo os códigos e as fotos já escolhidas.

O seletor reúne 63 avatares predefinidos de membros e memes da turma. Fotos de versões anteriores continuam visíveis no perfil até serem trocadas. No perfil, **to triste** aplica o avatar especial imediatamente. Para trocar de volta, escolha um avatar da coleção e salve.

## Excluir canais e salas

O administrador pode passar o mouse sobre um canal de texto ou sala de voz e clicar na lixeira. A confirmação informa o que será removido. Excluir um canal de texto apaga seu histórico, enquanto excluir uma sala de voz desconecta os participantes. A comunidade precisa manter pelo menos um canal de texto.

## Chat, chamadas e atalhos

Clique em uma sala de voz para ver as pessoas e transmissões daquela call. Clique em um canal de texto para voltar ao chat. O áudio da call continua e os controles ficam no rodapé. **Mostrar membros** abre a lista lateral sob demanda.

Para colar uma imagem, use Ctrl+V no campo de mensagem e confirme em **Enviar imagem**. A transmissão tem um botão para entrar e sair da tela cheia. Em **Configurações de áudio**, clique no atalho desejado, pressione a combinação de teclas e salve. A opção **Supressão avançada de ruído** usa RNNoise no próprio computador.

## Sons do aplicativo

O alto-falante do cabeçalho permite ajustar o volume e silenciar os avisos de entrada e saída da call. Os avisos mostram também o apelido. As preferências são locais e ficam salvas. Consulte [Sons do Resenhax](docs/SONS.md).

## Figurinhas

No chat, clique em **Figurinhas** e escolha um dos 24 espaços para adicionar uma imagem PNG, JPG, WebP ou GIF de até 8 MB. O aplicativo transforma a imagem em uma figurinha quadrada e preserva a transparência. Em GIFs, usa o primeiro quadro. Clique em uma figurinha e depois em **Enviar figurinha**. Use **Remover** para liberar o espaço. As mensagens já enviadas permanecem no histórico. A coleção pertence ao seu dispositivo no servidor da comunidade.

## Como funciona

| Peça | Tecnologia e responsabilidade | Código |
|---|---|---|
| Aplicativo | Electron abre a interface do cliente, solicita permissões e gerencia o processo local de mídia. | [desktop/main.cjs](desktop/main.cjs) |
| Interface | React, Vite, Lucide e fontes locais. O perfil e a sala usam a mesma representação da foto. | [src/Profile.jsx](src/Profile.jsx) e [src/main.jsx](src/main.jsx) |
| Chat | Node.js, HTTP e WebSocket autenticado. Mensagens ficam gravadas antes de serem publicadas. Histórico em blocos de 60. | [server/app.mjs](server/app.mjs) e [server/realtime.mjs](server/realtime.mjs) |
| Identidade e fotos | SQLite, identidade por dispositivo, sessão por cookie HttpOnly e convite reutilizável. Foto quadrada JPEG de 256 px recodificada no servidor. | [server/accounts.mjs](server/accounts.mjs) e [server/db.mjs](server/db.mjs) |
| Chamadas | O servidor concede acesso por sala. LiveKit encaminha as faixas WebRTC. O cliente publica áudio, vídeo e tela sob demanda. | [src/Call.jsx](src/Call.jsx) e [server/media.mjs](server/media.mjs) |
| Radmin VPN | O anfitrião liga HTTPS e WSS com identidade vinculada ao convite. O LiveKit anuncia o endereço da interface virtual para mídia por UDP. | [server/radmin.mjs](server/radmin.mjs) e [guia](docs/RADMIN.md) |
| Nuvem | Uma VM Linux executa app, Caddy e LiveKit. O volume do app guarda o banco. | [compose.yaml](compose.yaml) e [guia de implantação](deploy/README.md) |

O desenho usa [Sharkord](https://github.com/Sharkord/sharkord) como referência para canais, [Atrium](https://github.com/atriumchat/atrium) para avatar e sessão e [Outpost](https://github.com/blindrun/outpost-chat) para a concessão por sala. O código da aplicação foi escrito para este projeto. As bibliotecas vêm dos seus pacotes oficiais. A solução segue as orientações de [segurança do Electron](https://www.electronjs.org/docs/latest/tutorial/security) e [concessões do LiveKit](https://docs.livekit.io/frontends/reference/tokens-grants/). Não houve auditoria independente.

## Desenvolver no Windows

Use Node.js 24.14 ou mais recente. No PowerShell, abra a pasta que contém este arquivo e execute os comandos abaixo. O primeiro preparo baixa o servidor oficial LiveKit 1.14.1 para Windows x64 e verifica o SHA-256. O pacote de fontes não contém executáveis, bibliotecas baixadas ou contas.

```powershell
npm.cmd ci
npm.cmd run prepare:win
npm.cmd run desktop
```

Para rodar no navegador, use `npm.cmd run build` e depois `npm.cmd start`. Abra o endereço mostrado no terminal. O modo web iniciado desta forma usa o banco local em `data/`. Para gerar outro pacote portátil, execute `npm.cmd run package:win` e consulte `release/`.

## Verificação

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run prepare:win
npx.cmd playwright install chromium
npm.cmd run test:media
npm.cmd run test:desktop
node tests/group.mjs
node tests/gallery.mjs
node tests/call-controls.mjs
```

Com o adaptador Radmin ativo, use `npm.cmd run test:radmin`. O teste inicia temporariamente um anfitrião de teste na interface VPN. Não use o ambiente de testes para conversar com o grupo.

- Nesta prévia, os testes locais cobrem o adaptador Radmin, a validação do endereço e do certificado, autorização por canal, convite simultâneo reutilizável, cookie seguro com a origem de nuvem, bloqueio de edição alheia e encerramento da sessão.
- Com dois clientes isolados e dispositivos simulados, passaram o chat, atualização da foto em outro cliente, persistência, reações, busca e chamadas com áudio e vídeo nos dois sentidos. O teste mediu pacotes de áudio, quadros de vídeo decodificados e reprodução nos elementos da interface.
- O teste de grupo isolou dez dispositivos no mesmo PC. Cada uma reproduziu nove áudios, com nove clientes recebendo o vídeo de uma câmera simulada. Na janela de 1320 × 820, as dez pessoas ficaram visíveis na chamada ampliada. O teste não cobre dez câmeras ao mesmo tempo.
- No Windows foram testados o executável extraído, o entrada por apelido, o envio de mensagem, o ingresso na sala, a câmera e o microfone simulados e a reabertura com histórico. Os testes usam identidades descartáveis e uma pasta separada.
- O teste do Radmin passou nesta prévia e usa dois aplicativos Electron isolados no mesmo PC. Verifica rejeição de uma identidade incorreta, entrada por apelido, leitura do chat, bloqueio de controle do anfitrião por convidado, áudio simulado nos dois sentidos, compartilhamento de uma animação sintética nos dois sentidos, reconexão e fim da hospedagem. Não captura o monitor real.
- O Compose foi validado com `docker compose config --quiet`. O servidor de mídia leu os parâmetros de portas. Não houve implantação externa nem teste prolongado de carga, de periféricos reais, de captura do monitor ou de chamadas entre redes diferentes.

## Limites da primeira versão

- Todos os membros da comunidade podem ver os canais, o histórico e os perfis. Não há mensagem direta, salas com acesso por cargo, bloqueio de membros ou contas com senha.
- As sessões expiram após 365 dias. O código inicial de administrador serve apenas para o primeiro dispositivo na nuvem. Não existe sincronização automática entre uma instalação local e outra na nuvem.
- As mensagens e fotos ficam legíveis no banco para o operador. A versão não oferece criptografia ponta a ponta. Os participantes devem confiar no operador.
- O pacote de teste é distribuído como ZIP. A compatibilidade de redes restritivas depende de validar TCP ou configurar TURN/TLS.

Antes de abrir o servidor para o grupo, priorize a restauração de backup, revogação de acesso, teste de voz durante partidas e TURN/TLS se necessário. A seleção de microfone e câmera e o modo segurar para falar são boas próximas funções para jogadores.

## Materiais do projeto

As artes, o método de geração e os prompts estão em [ARTES.md](ARTES.md). O pacote de Windows inclui avisos de bibliotecas em Licencas, a licença do Electron, os avisos do Chromium e a licença do LiveKit.
