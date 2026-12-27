# Piloto do Resenhax no Amazon EC2 em São Paulo

## Conta pessoal

Use o [cadastro avançado da AWS](https://docs.aws.amazon.com/accounts/latest/reference/getting-started.html) com seu e-mail pessoal e selecione **Free Plan**. Nessa modalidade de cadastro a AWS pede um meio de pagamento válido e pode solicitar verificação por telefone. Para clientes novos elegíveis, o plano dá US$ 100 iniciais e encerra após seis meses ou quando o saldo acaba, o que acontecer primeiro. Confira no console se a conta foi ativada com **Free Plan** e se o crédito aparece antes de criar a VM. [Regras do Free Plan](https://aws.amazon.com/pt/free/free-tier-faqs/)

## VM em São Paulo

No console do **EC2**, selecione **América do Sul (São Paulo)** (`sa-east-1`). Abra **Iniciar instância** e use os seguintes parâmetros. [Parâmetros do EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-instance-launch-parameters.html)

| Configuração | Valor |
|---|---|
| Nome | `resenhax-piloto` |
| Imagem | Ubuntu Server 24.04 LTS, x86-64, publicada pela Canonical |
| Instância | `t3.small`, 2 vCPUs e 2 GiB de RAM, se marcada como elegível no console |
| Créditos de CPU | Standard |
| Disco raiz | 30 GiB gp3, com criptografia |
| Rede | VPC padrão, sub-rede pública e IPv4 público automático |
| Acesso | Chave SSH, IMDSv2 obrigatório |

A `t3.small` é o ponto de partida para dois clientes com uma transmissão. Teste com a turma depois de medir CPU, memória e tráfego. Se os 2 GiB limitarem a compilação ou o teste, confira a disponibilidade de `m7i-flex.large` no Free Plan e o saldo antes de aumentar a instância. [EC2 elegível](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) · [Tipos por região](https://docs.aws.amazon.com/ec2/latest/instancetypes/ec2-instance-regions.html)

Crie um grupo de segurança para esta VM. [Grupos de segurança no EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/changing-security-group.html)

| Entrada | Origem | Uso |
|---|---|---|
| TCP 22 | **My IP**, somente o IPv4 atual de quem administra | SSH |
| UDP 51820 | `0.0.0.0/0` para participantes com IP dinâmico | WireGuard |

As portas do chat, da sinalização e da mídia ficam dentro do túnel. A VM pode sair para baixar imagens Docker, instalar atualizações e enviar backups. Use o IPv4 da instância no `Endpoint` do WireGuard. Um reboot mantém o endereço público. Se a instância for parada e iniciada, confira o IPv4 e atualize o `Endpoint` dos clientes caso ele tenha mudado. [Ciclo da instância e endereços](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-instance-lifecycle.html)

## Subir o servidor e conferir o backup

Envie o pacote de implantação pelo PowerShell. Ajuste o IPv4 e os dois caminhos. O usuário de acesso da imagem Ubuntu é `ubuntu`. [SSH no EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/connect-to-linux-instance.html)

```powershell
$vmIp = 'IPV4_PUBLICO_DA_VM'
$sshKey = 'CAMINHO_DA_CHAVE_PRIVADA'
$pacote = 'CAMINHO_DO_RESENHAX_PILOTO_AWS_TAR_GZ'
scp -i $sshKey $pacote "ubuntu@${vmIp}:resenhax-piloto-aws.tar.gz"
ssh -i $sshKey "ubuntu@$vmIp"
```

Na VM, instale o WireGuard e o restic com `sudo apt update && sudo apt install -y wireguard restic`. Instale [Docker Engine e Compose v2 para Ubuntu](https://docs.docker.com/engine/install/ubuntu/). Extraia o pacote e abra o diretório de implantação.

```bash
sudo install -d -m 0755 /opt/resenhax
sudo tar -xzf ~/resenhax-piloto-aws.tar.gz -C /opt/resenhax
cd /opt/resenhax
```

Siga o [guia compartilhado a partir da seção WireGuard](ORACLE-WIREGUARD.md#wireguard). Ele configura os clientes Windows, inicializa o Resenhax e o LiveKit com a VM e programa um backup diário criptografado do SQLite com restic. O exemplo usa bucket privado externo no R2 para a cópia sobreviver ao encerramento do piloto. Confira a cota e a retenção antes de colocar anexos reais. [Cotas do R2](https://developers.cloudflare.com/r2/pricing/#free-tier)

## Validar com o computador de casa desligado

1. Em dois PCs com chaves WireGuard distintas, abra `https://10.229.83.1` em **Trocar servidor** no Resenhax. Entre na mesma sala, teste voz nos dois sentidos e uma transmissão de tela.
2. Envie uma imagem e um documento de teste. Rode o backup, restaure o snapshot em um diretório isolado e confira o histórico e os anexos.
3. Reinicie a VM, confirme que os serviços e o timer voltaram, desligue o PC que antes hospedava e repita a chamada nos outros dois PCs.
4. Confira o saldo em **Billing and Cost Management** após a chamada. Preserve a cópia externa antes de o piloto terminar.

## Configuração do piloto em execução

A VM `resenhax-piloto` foi criada em `sa-east-1` com Ubuntu 26.04.1 LTS, `t3.small` e 30 GiB gp3 criptografados. O WireGuard, o Resenhax e o LiveKit iniciam automaticamente com o sistema. O firewall da VM e o grupo de segurança limitam o SSH ao IPv4 do administrador. Atualize as duas regras se esse endereço mudar.

O restic grava snapshots do SQLite em `/var/backups/resenhax` diariamente às 00:00 UTC. A senha fica em `/etc/resenhax/restic-password`, e a retenção conserva até sete dias e quatro semanas com possíveis sobreposições. O Data Lifecycle Manager também tira um snapshot criptografado do disco por dia, a partir das 09:00 UTC, e mantém os três mais recentes. Os snapshots do EBS ficam na mesma conta AWS. Antes do fim do Free Plan, exporte os dados que precisar guardar fora dela. [Snapshots com Data Lifecycle Manager](https://docs.aws.amazon.com/ebs/latest/userguide/snapshot-ami-policy.html)
