# Prévia 0.4.0-beta.6

As salas de voz mostram avatar e apelido dos participantes. **Ver hosts** abre a seleção de servidores para clientes do Radmin. As imagens coladas podem ser enviadas com Enter. Os avisos sonoros são de entrada e saída da chamada.

Ao hospedar, escolha o nome da comunidade. A tela inicial mostra quem está hospedando pelo Radmin, e os clientes podem selecionar o servidor pelo nome. A barra lateral exibe o nome na nova capa com a traíra.

O [atualizador](ATUALIZACOES.md) consulta o GitHub ao abrir e a cada cinco minutos. Pelo [Radmin](RADMIN.md), o aplicativo encontra o anfitrião. Depois da aprovação inicial, mostra quem está online na tela inicial e reconecta automaticamente.

Os [avisos de entrada e saída da call](SONS.md) têm volume e preferências locais. O seletor traz a correção dos nomes de Pete Magrela e Damiani.

Nesta prévia, o Windows abre com a escolha entre hospedar neste PC e entrar como cliente. O chat fica separado da visualização da call, que continua conectada quando você troca de canal. A lista geral de membros abre sob demanda. YouTube sincronizado, temas da comunidade e cor do perfil foram retirados.

## O que está disponível

| Pedido | Comportamento |
|---|---|
| Volume por pessoa | Controle de 0 a 100% em cada participante remoto da chamada. Afeta apenas quem ajustou. |
| Mutar uma pessoa | Botão em cada participante. O áudio da transmissão tem controle separado. |
| Redução de ruído | Habilitada por padrão. Pode ser alterada em Configurações de áudio. Usa RNNoise no dispositivo, com redução nativa como alternativa se o filtro não carregar. |
| Transmissão adaptável | O quadro acompanha a proporção do vídeo recebido. O vídeo inteiro permanece visível. |
| Tela cheia | Botão na transmissão ou duplo clique. Use o botão de saída ou Esc para voltar. |
| Ocultar transmissão | Botão Ocultar tela, com opção de mostrar novamente. |
| Tela com áudio | Marcar Compartilhar áudio do computador antes de iniciar a transmissão. Captura o áudio geral do PC no aplicativo Windows. |
| Atalhos | Configurações de áudio permite gravar as teclas e mudar os atalhos globais do microfone e do áudio. Padrões Ctrl+Shift+M e Ctrl+Shift+D. As escolhas ficam salvas. |
| Efeitos de voz | Natural, Rádio, Robô e Voz de esquilo em Configurações de áudio. Voz de esquilo deixa a fala mais aguda e funciona junto com a supressão de ruído. |
| Convite reutilizável | Um mesmo convite aceita vários dispositivos por 30 dias. |
| Sem cadastro ou senha | Entrar com apelido. A instalação guarda uma identidade para recuperar perfil e figurinhas no mesmo servidor. |
| Lista online | A lateral mostra somente pessoas conectadas. Autores antigos continuam no histórico. |
| Imagens e GIFs | Envio pelo botão do chat ou por Ctrl+V no campo da mensagem com confirmação. |
| Guardar figurinha recebida | Salvar figurinha na mensagem copia para o primeiro dos 24 espaços livres. |

## Migração dos dados

Na primeira abertura com um banco anterior, o aplicativo cria uma cópia consistente com sufixo `.before-guest-<data>.sqlite`. As senhas antigas são desativadas e as sessões anteriores encerradas. Os registros de autoria e o histórico são preservados. As contas antigas deixam de servir para entrar e não aparecem como usuários offline.

Cada instalação passa a usar seu próprio perfil. O primeiro dispositivo que entra no servidor local assume a administração. Na nuvem, o primeiro acesso exige o código inicial no campo Convite do grupo. Os próximos dispositivos usam o convite gerado pelo administrador.

O arquivo `cliente.txt` na pasta de dados do aplicativo identifica esta instalação. No navegador, a identidade fica no armazenamento local. Apagar estes dados pode impedir a recuperação do perfil anterior. O apelido não é uma senha e pode se repetir entre pessoas.

## Validação realizada

- Quatorze testes de servidor passaram, incluindo entrada por apelido, convite reutilizável, migração com backup, sessão, permissões e imagens.
- Dois clientes com dispositivos sintéticos validaram áudio e câmera nos dois sentidos, volume individual, mute, presença somente online, salvar figurinha, proporção da transmissão, tela cheia e ocultar/mostrar tela.
- O aplicativo Electron abriu, entrou com apelido, enviou mensagem, usou microfone/câmera sintéticos e recuperou sessão e histórico ao reabrir.

## O que continua pendente

- **Escolher áudio por aplicativo.** A captura atual envia o áudio geral do computador. Isolar navegador, jogo ou múltiplos processos precisa de integração específica de captura de áudio do Windows.
- **Microfones e áudio reais.** Avaliar ruído, eco, qualidade dos efeitos e captura de som do PC durante um jogo. Os testes automatizados usam dispositivos simulados.
- **Radmin entre computadores.** O teste local com duas instâncias confirmou convite, chat, chamada, transmissão sintética e reconexão sem novo convite. Falta o teste entre PCs do grupo.
- **Nuvem permanente.** Esta mudança não publica um servidor. O modo Radmin continua dependendo do PC anfitrião.

## Roteiro de teste com a turma

1. Fechar a versão anterior, extrair o pacote completo e abrir Resenhax.exe. O anfitrião escolhe Hospedar neste PC, entra com apelido e ativa a hospedagem Radmin.
2. Compartilhar um único convite com dois amigos. Confirmar apelidos, fotos e apenas membros online na lateral.
3. Entrar em Fogueira. Ajustar volume, mutar e voltar a ouvir cada amigo. Conferir os atalhos com o jogo em primeiro plano.
4. Alternar a redução de ruído e os efeitos de voz, ouvindo a voz em outro PC.
5. Marcar áudio do PC, transmitir uma tela ou janela e conferir o som no outro PC. Abrir tela cheia, sair com Esc, mutar a tela e ocultar/mostrar.
6. Enviar uma imagem, um GIF e uma figurinha. Outro participante salva a figurinha e a envia de volta.
