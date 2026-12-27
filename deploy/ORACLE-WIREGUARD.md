# Piloto do Resenhax na Oracle Cloud

## Conta e VM

Na inscrição brasileira, prossiga quando houver uma opção válida para o seu tipo de cadastro. A documentação ainda menciona CPF, e há um chamado na comunidade da Oracle sobre formulários que só disponibilizam Corporate. Use o chat de inscrição para pedir a rota oficial de cadastro individual. [Ajuda da Oracle para inscrição](https://docs.oracle.com/pt-br/iaas/Content/GSG/Tasks/signinginIdentityDomain.htm) · [Chamado da comunidade Oracle](https://community.oracle.com/customerconnect/discussion/985717/free-tier-signup-in-brazil-only-corporate-customer-type-individual-missing)

Com a conta ativa, selecione **Brazil East (São Paulo)** como região inicial antes de confirmar. Em **Compute → Instances → Create instance**, use **Ubuntu 24.04 LTS ARM64**, **VM.Standard.A1.Flex**, **2 OCPUs**, **12 GB** e **50 GB de boot**. Confira o selo **Always Free** e as cotas antes de confirmar. Use uma sub-rede pública com IPv4 público e uma chave pública SSH. No firewall da OCI, autorize **TCP 22** apenas para o IP da administração e **UDP 51820** para os participantes com IP dinâmico. Mantenha 443, 8443, 7881, 7882, 4390 e 7880 fechadas no IP público. [Tutorial de VM da OCI](https://docs.oracle.com/en-us/iaas/Content/Compute/tutorials/first-linux-instance/overview.htm) · [Recursos Always Free](https://docs.oracle.com/pt-br/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

## WireGuard

Na VM, instale WireGuard, Docker Engine com Compose v2 e restic. Confira o caminho de `docker`, `bash` e `restic` no host. Use o diretório `/opt/resenhax` para o código-fonte e mantenha os arquivos de implantação sob controle do administrador. O plano usa a rede `10.229.83.0/24`. Verifique se ela está livre nos computadores do grupo. [WireGuard](https://www.wireguard.com/install/) · [Docker Engine](https://docs.docker.com/engine/install/)

Na VM, gere a chave do servidor com `wg genkey` em um arquivo acessível apenas ao root e derive a pública com `wg pubkey`. Em `/etc/wireguard/wg0.conf`, com acesso restrito, inclua uma seção como esta e repita `[Peer]` para cada cliente com um IP diferente.

```ini
[Interface]
Address = 10.229.83.1/24
ListenPort = 51820
PrivateKey = CHAVE_PRIVADA_DO_SERVIDOR

[Peer]
PublicKey = CHAVE_PUBLICA_DO_CLIENTE
AllowedIPs = 10.229.83.2/32
```

No WireGuard para Windows, cada membro cria um túnel e mantém a chave privada no próprio PC. Envie ao administrador apenas a chave pública. O primeiro cliente pode usar esta configuração. Os demais recebem endereços diferentes, de `.3` em diante.

```ini
[Interface]
PrivateKey = CHAVE_PRIVADA_DO_CLIENTE
Address = 10.229.83.2/32

[Peer]
PublicKey = CHAVE_PUBLICA_DO_SERVIDOR
Endpoint = IPV4_PUBLICO_DA_VM:51820
AllowedIPs = 10.229.83.1/32
PersistentKeepalive = 25
```

No firewall do Ubuntu, permita **UDP 51820** na interface pública. Na `wg0`, permita **TCP 443, 8443 e 7881** e **UDP 7882**. Confira as regras existentes antes de alterar o firewall, especialmente a regra que mantém seu acesso SSH. O túnel encaminha apenas tráfego destinado ao Resenhax. Ative a interface com `sudo systemctl enable --now wg-quick@wg0` e confira o handshake com `sudo wg show wg0`.

## Resenhax e LiveKit

Execute na VM, em `/opt/resenhax`, como administrador. Os nomes abaixo satisfazem o gerador existente. O Compose da VPN substitui os endereços do app pelas URLs da VPN.

```sh
docker run --rm -u "$(id -u):$(id -g)" -v "$PWD:/app" -w /app node:24-bookworm-slim \
  node deploy/setup.mjs chat.resenhax.internal rtc.resenhax.internal
docker compose -f compose.yaml -f deploy/compose.wireguard.yaml config --quiet
docker compose -f compose.yaml -f deploy/compose.wireguard.yaml build app
install -m 0644 deploy/resenhax-vpn.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now resenhax-vpn.service
```

O Caddy usa uma autoridade local neste piloto. Extraia **apenas o certificado público** com `docker compose -f compose.yaml -f deploy/compose.wireguard.yaml cp proxy:/data/caddy/pki/authorities/local/root.crt ./resenhax-vpn.crt`. Confira o SHA-256 do arquivo por um canal confiável antes de instalar a raiz no repositório **Autoridades de Certificação Raiz Confiáveis** do usuário Windows. A chave privada da autoridade fica na VM. Preserve o volume do Caddy para manter a mesma raiz após atualizações. [HTTPS interno do Caddy](https://caddyserver.com/docs/automatic-https#local-https)

Com a VPN ativa, selecione **Trocar servidor** no Resenhax e informe `https://10.229.83.1`. Em uma comunidade vazia, o primeiro acesso usa o `BOOTSTRAP_CODE` do `.env` local da VM. Gere os convites pelo app. Para migrar uma comunidade existente, restaure uma cópia isolada do banco e confirme a recuperação do administrador antes do corte. Ao mudar de endereço, a identidade do dispositivo pode mudar.

## Cópia diária em bucket privado

Crie um bucket privado só para backups. O exemplo usa Cloudflare R2 com credenciais S3 restritas ao bucket. A senha do repositório restic precisa de uma cópia privada fora da VM. O timer guarda o SQLite, incluindo dados que estavam no WAL. Guarde `.env`, a configuração do WireGuard e a autoridade do Caddy em cópias privadas separadas para restaurar o mesmo endereço e a mesma relação de confiança. [R2 e API S3](https://developers.cloudflare.com/r2/api/s3/) · [Restic e repositórios](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html)

Crie `/etc/resenhax/backup.env` como root com permissão `0600`. Os valores são exemplos.

```ini
RESTIC_REPOSITORY=s3:https://ID_DA_CONTA.r2.cloudflarestorage.com/resenhax-backup
RESTIC_PASSWORD_FILE=/etc/resenhax/restic-password
AWS_ACCESS_KEY_ID=CHAVE_S3_DO_BUCKET
AWS_SECRET_ACCESS_KEY=SEGREDO_S3_DO_BUCKET
```

Crie o arquivo de senha com permissão `0600`. Inicialize o repositório uma única vez com `systemd-run --wait --pipe -p EnvironmentFile=/etc/resenhax/backup.env /usr/bin/restic init`. Em seguida, rode como root:

```sh
install -m 0644 deploy/resenhax-backup.service deploy/resenhax-backup.timer /etc/systemd/system/
systemctl daemon-reload
systemctl start resenhax-backup.service
systemctl enable --now resenhax-backup.timer
systemctl list-timers resenhax-backup.timer
```

Confira `journalctl -u resenhax-backup.service`. Restaure o último snapshot para um diretório de teste e confira o SQLite com `PRAGMA integrity_check`. O timer mantém as cópias criadas. Acompanhe o espaço do bucket e defina a retenção depois de validar a restauração.

## Aceitação

1. Em dois computadores com WireGuard, entre na mesma sala e verifique o áudio e uma transmissão de tela. Confira no WebRTC que o endereço do candidato do servidor é `10.229.83.1`. De fora da VPN, o endereço privado deve ficar indisponível.
2. Envie uma imagem e um documento pequenos, execute o backup e confirme o histórico e os anexos em uma restauração isolada. O app ainda não aceita uploads de vídeo MP4 ou WebM no chat.
3. Reinicie a VM e confirme que a VPN, o chat e o LiveKit voltam sozinhos. Repita a chamada com o computador que hospedava em casa desligado.
