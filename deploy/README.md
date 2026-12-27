# Publicar uma comunidade Resenhax

Para o piloto na AWS em São Paulo, siga o [guia do EC2](AWS.md). O [guia de implantação com WireGuard](ORACLE-WIREGUARD.md) também cobre o Compose da VPN e o backup diário reutilizados no EC2.

O modelo é para **uma VM Linux com IPv4 público, Docker Engine e Docker Compose v2 ou posterior**, usando rede do host. O app e o LiveKit ficam na mesma máquina, com Caddy atendendo dois nomes DNS. Nenhum domínio ou servidor foi contratado. O Docker local estava parado durante a preparação. Os arquivos passaram pela validação de configuração, sem um ensaio de produção.

## 1. Preparar a máquina e o DNS

1. Escolha uma região próxima do grupo. Para a primeira tentativa, confira as cotas de uso gratuito da Oracle Cloud e a disponibilidade na região inicial. A imagem [LiveKit v1.14.1](https://hub.docker.com/r/livekit/livekit-server/tags?name=v1.14.1) possui versões para Linux amd64 e arm64.
2. Aponte dois registros A para o mesmo IPv4 público. Exemplos fictícios são `chat.exemplo.com` e `rtc.exemplo.com`. Na primeira instalação use DNS direto, sem um segundo proxy. Evite registros AAAA sem IPv6 operacional. É preciso controlar os dois nomes, que podem ser subdomínios de um domínio existente.
3. Instale o Docker conforme a [documentação da sua distribuição](https://docs.docker.com/engine/install/). Atualize a VM, limite o SSH à administração e confira as regras do provedor e do sistema operacional.

| Porta da VM | Quem precisa acessar | Função |
|---|---|---|
| TCP 80 e 443 | Clientes e autoridade certificadora | HTTPS, renovação de certificados e WebSocket seguro pelo Caddy |
| UDP 7882 | Participantes | WebRTC por UDP multiplexado |
| TCP 7881 | Participantes | Alternativa de mídia para conexões sem UDP |
| TCP 4390 e 7880 | Somente o próprio host | App e sinalização LiveKit atrás do Caddy. Mantenha ambas fechadas para a internet. |

O [guia de portas do LiveKit](https://docs.livekit.io/transport/self-hosting/ports-firewall/) descreve essas funções. O [Caddy faz o proxy de WebSockets](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy) e cuida do [HTTPS automático](https://caddyserver.com/docs/automatic-https). Os serviços acessam a rede do host, por isso este modelo é para uma VM Linux que você administra.

## 2. Criar credenciais e subir

Copie só o código-fonte para uma pasta privada na VM. Dentro da pasta que contém `compose.yaml`, **substitua os dois endereços** no primeiro comando e execute os demais em sequência. O gerador usa Node.js no contêiner para criar o arquivo local com permissão restrita. Ele se recusa a sobrescrever um arquivo existente.

```sh
docker run --rm -u "$(id -u):$(id -g)" -v "$PWD:/app" -w /app node:24-bookworm-slim node deploy/setup.mjs chat.exemplo.com rtc.exemplo.com
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

O arquivo `.env` traz o nome do grupo, os endereços, as credenciais do LiveKit e o código para criar o primeiro administrador. Edite `COMMUNITY_NAME` se desejar e rode `docker compose up -d` para aplicar alterações. Não inclua esse arquivo em repositórios, capturas ou mensagens. A saída do Compose sem `--quiet` pode exibir segredos.

## 3. Entrar e testar

- Confira a resposta pública de `https://chat.exemplo.com/api/state`. Antes do primeiro acesso, espere `first=true`, `local=false` e `media=true`. O último campo só sinaliza a existência da configuração.
- Acesse a tela pelo navegador ou pelo botão **Trocar servidor** no Resenhax. Leia `BOOTSTRAP_CODE` no arquivo privado da VM e use-o no campo **Convite do grupo** ao entrar com o primeiro apelido. Os outros dispositivos exigem um convite reutilizável gerado pelo administrador.
- Gere um convite e teste em outro computador com conexão diferente. Confira mensagens, foto e chamada de pelo menos dez minutos com um participante por Wi-Fi e outro em rede móvel. Repita com o jogo aberto e câmera ligada.
- Se o chat funcionar e a mídia falhar, verifique o certificado de `rtc`, as rotas de rede, as duas portas de mídia e a descoberta do IP público. O padrão do modelo usa `use_external_ip: true`. Para redes restritivas avalie a [configuração oficial com TURN/TLS](https://docs.livekit.io/transport/self-hosting/vm/). Não há TURN/TLS neste modelo. Não use o modo de desenvolvimento do LiveKit na internet.

## 4. Guardar e restaurar os dados

O volume `brasa-data` contém o banco do app, identidades de dispositivos, fotos e sessões. Proteja o conteúdo como dado pessoal. Guarde também uma cópia privada do arquivo de configuração. O encerramento do serviço interrompe o chat. Combine a janela de manutenção com o grupo. Para tirar uma cópia consistente do banco com o app parado, rode a sequência abaixo na pasta do projeto.

```sh
umask 077
arquivo="brasa-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
docker compose stop app
docker compose run --rm -T --no-deps app tar -czf - -C /data . > "$arquivo"
docker compose start app
tar -tzf "$arquivo"
```

Confirme que o arquivo contém `brasa.sqlite`, proteja uma cópia fora da VM e teste a restauração **em um projeto separado, com volume vazio**. Em uma máquina isolada com o código e a configuração, prepare a imagem com `docker compose -p brasa-teste build app` e extraia o backup no volume novo com `docker compose -p brasa-teste run --rm -T --no-deps app tar -xzf - -C /data < backup.tar.gz`. Substitua o nome pelo caminho do arquivo salvo. Não inicie a segunda instalação nas mesmas portas de produção. Verifique o histórico e a foto. Não execute `docker compose down -v` no servidor em uso, pois esse comando remove os volumes.

As etapas de implantação e restauração precisam de validação na VM escolhida. Não há backup automático, monitoramento, serviço de e-mail, moderação completa ou criptografia ponta a ponta neste piloto.
