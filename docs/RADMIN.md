# Resenhax · Voz e tela pelo Radmin VPN

O PC anfitrião executa o chat e o servidor de mídia. Todos usam o pacote do Windows x64. Não é preciso alugar uma máquina, configurar DNS ou redirecionar portas no roteador. O grupo só fica online enquanto o anfitrião estiver com o aplicativo aberto, a hospedagem ativa e o Radmin conectado.

## 1. Prepare a rede uma vez

1. Baixem o [Radmin VPN oficial](https://www.radmin-vpn.com/pt/) em todos os PCs. Só é necessário o VPN. O aplicativo não usa controle remoto do Windows.
2. O anfitrião cria uma rede privada no Radmin, escolhe uma senha exclusiva e compartilha o nome e a senha em particular com o grupo. Evitem redes públicas de jogos.
3. Cada amigo escolhe **Entrar em rede**, informa esses dados e confere se o anfitrião aparece online. O Radmin deve mostrar um IPv4 começando com 26 em cada PC. [Ajuda oficial do Radmin](https://www.radmin-vpn.com/help/index.html).
4. Fechem a versão anterior, extraiam o ZIP novo inteiro em uma pasta separada e abram **Resenhax.exe**. O histórico continua na mesma pasta de dados. Se você usou o script de firewall antes, atualize as regras para o novo caminho do executável. Consulte [como atualizar pelo aplicativo](ATUALIZACOES.md).

## 2. No PC anfitrião

1. Selecione **Hospedar neste PC**, defina o nome do servidor e entre com seu apelido. O nome aparece na lista de servidores para clientes e na barra lateral da comunidade. O primeiro dispositivo local passa a administrar a comunidade. Se estiver conectado a outro servidor, use **Ctrl+Shift+L** para voltar ao local.
2. Fora de uma chamada, abra **Convidar amigos → Hospedar via Radmin**. Aguarde o recarregamento. A opção passa a mostrar a hospedagem ativa.
3. Abra **Pedidos de entrada** para aprovar cada dispositivo novo. Para instalações anteriores, **Gerar convite Radmin** ainda oferece um convite reutilizável por 30 dias.
4. Para desligar, saia da chamada e use **Convidar amigos → Parar hospedagem**. Sair no PC anfitrião ou fechar o app também interrompe o serviço. Ao reabrir, ative a hospedagem novamente. Os usuários e o histórico continuam no PC anfitrião.

A hospedagem disponibiliza a comunidade local existente. Os convidados cadastrados verão os canais, as mensagens antigas e os perfis. A senha da rede Radmin continua necessária. O aplicativo pede apenas o apelido e identifica cada instalação. Só aceite membros de confiança.

## 3. No PC de cada amigo

1. Entre na mesma rede no Radmin. A primeira tela mostra os apelidos dos anfitriões online e os nomes dos servidores deles. Escolha **Entrar como cliente** e selecione um servidor na lista. Use **Buscar pelo IP do anfitrião** se ele não aparecer. Se já estiver em outro servidor, use o perfil para sair.
2. Compare o IP e a identidade exibidos com os do anfitrião antes de confirmar. Informe seu apelido e aguarde a aprovação.
3. Nas próximas aberturas, o mesmo dispositivo vê quem está online. Se só o último servidor estiver disponível, o app reconecta após alguns segundos. Quando houver outras opções, escolha um servidor na lista. Clique em **Ficar nesta tela** para interromper a reconexão.

## 4. Teste de cinco minutos com duas pessoas

| Ação | Resultado esperado |
|---|---|
| Escrevam em **#geral** | Os dois veem a mensagem e aparecem online. |
| Cliquem em **Fogueira** | A chamada mostra duas pessoas e ativa o microfone assim que for autorizado. A câmera começa desligada. |
| Falem no microfone | Cada um escuta o outro. Usem fones. **Ctrl+Shift+M** alterna o microfone se o atalho estiver livre. |
| Um participante clica em **Compartilhar tela** | Escolha um monitor ou uma janela. O espectador pode usar o botão de tela cheia ou dar dois cliques para focar a transmissão na chamada. |
| Cliquem em **Parar de compartilhar** e troquem de papel | A transmissão anterior desaparece e a conversa continua. |
| O anfitrião para e reativa a hospedagem | O amigo reconecta com a identidade do mesmo dispositivo. Se necessário, use o endereço para voltar. |

O seletor separa **Monitores** e **Janelas**. Ao compartilhar um monitor, notificações na tela também podem aparecer. A opção **Incluir áudio do computador** envia o som geral do PC. Cada espectador pode ajustar o volume da transmissão. A meta máxima de transmissão é 3840 × 2160 a 30 quadros/s, com até 6 Mb/s de vídeo por destinatário. A qualidade real se adapta à fonte e à rede. Com nove espectadores, planeje até 54 Mb/s de upload do anfitrião para uma tela nessa taxa, além de voz, câmeras e tráfego da VPN. Comecem com uma tela por vez.

## 5. Se algo falhar

| Sintoma | O que verificar |
|---|---|
| O botão de hospedagem não aparece | Abra o Resenhax no PC que criou a comunidade e use o administrador local. Saia da chamada antes de mudar de modo. |
| O app não encontrou o Radmin | Ligue o VPN, confira o adaptador **Radmin VPN** e seu IP 26.x.x.x. O app não escolhe Wi-Fi ou Ethernet como substituto. |
| O convite não conecta | Verifique a rede, o IP e a identidade do servidor. Confirme que o anfitrião clicou em **Hospedar via Radmin**. Peça outro convite se expirou, se o IP mudou ou se o certificado foi renovado. Confira o relógio dos dois PCs. |
| Há chat, mas a chamada não conecta | Verifique a sinalização TCP 4392 e a mídia UDP 7882 no anfitrião. Não há TURN neste modo. Um bloqueio de UDP pode impedir a chamada. |
| Entrou na chamada, mas falta som | Ative o microfone, confira **Ativar som da chamada**, o dispositivo padrão e as permissões de microfone para aplicativos da área de trabalho no Windows. |
| A tela trava ou a voz corta | Teste só voz, depois apenas uma tela, sem câmeras. Verifique o upload e se o Radmin indica conexão por retransmissão. |
| O grupo perdeu conexão | Confira se o PC anfitrião entrou em suspensão, fechou o app, mudou de IP ou saiu da rede. |

### Firewall opcional do anfitrião

O app não muda as regras do Windows. Se o firewall bloquear, use regras de entrada limitadas ao endereço local e à interface do Radmin, aos programas abaixo e aos IPs dos amigos. Mantenha o firewall ligado. Evite permissões amplas para todas as redes. Regras explícitas de bloqueio existentes podem prevalecer sobre as permissões.

| Aplicativo | Porta | Uso |
|---|---|---|
| Resenhax.exe | TCP 4391 | HTTPS, conta, conversa, fotos e presença |
| Resenhax.exe | TCP 4392 | Sinalização WSS do LiveKit |
| resources/app/bin/livekit-server.exe | UDP 7882 | Mídia WebRTC multiplexada |
| Resenhax.exe | UDP 4393 | Descoberta do anfitrião pela interface Radmin |

O ZIP traz **Firewall-Radmin.ps1**. Se necessário, abra PowerShell como administrador na pasta de Resenhax.exe. Substitua os IPs de exemplo pelos IPv4 dos amigos exibidos no Radmin. Inclua todos em uma execução. Cada execução substitui as regras específicas do Resenhax. A primeira linha simula a operação. A segunda aplica as regras.

```powershell
.\Firewall-Radmin.ps1 -Amigos '26.1.2.3','26.4.5.6' -WhatIf
.\Firewall-Radmin.ps1 -Amigos '26.1.2.3','26.4.5.6'
```

Para manter a permissão após uma atualização que muda a pasta do executável, acrescente **-PortasFixas**. A regra fica limitada à interface Radmin, às portas do Resenhax e aos IPs indicados. Qualquer serviço que escute nessas mesmas portas dentro desse escopo será alcançável. Aplique novamente se algum endereço mudar.

```powershell
.\Firewall-Radmin.ps1 -Amigos '26.1.2.3','26.4.5.6' -PortasFixas
```

Se o Windows restringir scripts, use as configurações avançadas do Firewall para criar as regras da tabela. Mantenha as políticas de execução existentes. Se mudar de pasta ou IP, atualize as regras. Para retirar as regras criadas pelo script, execute na mesma pasta como administrador.

```powershell
.\Firewall-Radmin.ps1 -Remover
```

O script acrescenta permissões. Ele não remove permissões mais amplas que possam existir. Consulte os parâmetros oficiais de [New-NetFirewallRule](https://learn.microsoft.com/en-us/powershell/module/netsecurity/new-netfirewallrule) e as [portas do LiveKit](https://docs.livekit.io/transport/self-hosting/ports-firewall/).

## Dados e transição para a nuvem

O anfitrião guarda identidades, fotos, galeria, histórico e convites em `%APPDATA%\Brasa\brasa.sqlite`. Feche o app antes de copiar o banco para um backup privado. O arquivo `radmin-tls.json` na mesma pasta contém a chave particular do servidor. Nunca o envie aos convidados ou ao GitHub. Cada convite vincula o endereço à impressão SHA-256 do certificado. O app verifica IP, validade, assinatura e impressão em uma sessão isolada, sem instalar uma autoridade no Windows. A conexão não oferece criptografia ponta a ponta entre participantes.

Todos os membros cadastrados têm acesso à comunidade enquanto a alcançarem e possuírem uma sessão ou identidade válida no dispositivo. Não há painel de expulsão nesta versão. Ao retirar alguém, remova-o da rede privada, troque a senha da VPN, revise as regras do firewall e encerre a hospedagem se precisar suspender o acesso do grupo.

Na migração futura, guarde o backup, siga a documentação de implantação da nuvem e valide a importação em uma cópia. Não existe sincronização automática do banco. O servidor na nuvem usa domínio HTTPS e credenciais próprias. O endereço da VPN deixa de ser necessário.
