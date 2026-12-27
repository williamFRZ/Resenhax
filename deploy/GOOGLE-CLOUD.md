# Piloto no Google Cloud em Osasco

Ative a avaliação e vincule o projeto do piloto a essa conta de faturamento. A configuração abaixo usa o crédito de avaliação, inclusive para VM, disco, IPv4 e tráfego. Confirme a avaliação ativa antes de provisionar. [Condições do Google Cloud](https://docs.cloud.google.com/free/docs/free-cloud-features?hl=pt-br)

## VM e rede

Crie um projeto dedicado no Console, selecione-o e abra o **Cloud Shell**. Os comandos usam uma VPC própria, uma VM padrão em Osasco e SSH pelo IAP. O IP público recebe WireGuard por UDP. Chat e mídia usam apenas o túnel. [Regiões](https://docs.cloud.google.com/compute/docs/regions-zones) · [SSH pelo IAP](https://docs.cloud.google.com/compute/docs/connect/ssh-using-iap)

```bash
set -e
gcloud config get-value project
gcloud services enable compute.googleapis.com iap.googleapis.com
gcloud compute networks create resenhax-piloto --subnet-mode=custom
gcloud compute networks subnets create resenhax-osasco \
  --network=resenhax-piloto --region=southamerica-east1 --range=10.229.84.0/24
gcloud compute firewall-rules create resenhax-wireguard \
  --network=resenhax-piloto --direction=INGRESS --allow=udp:51820 \
  --source-ranges=0.0.0.0/0 --target-tags=resenhax-piloto
gcloud compute firewall-rules create resenhax-ssh-iap \
  --network=resenhax-piloto --direction=INGRESS --allow=tcp:22 \
  --source-ranges=35.235.240.0/20 --target-tags=resenhax-piloto
gcloud compute instances create resenhax-piloto --zone=southamerica-east1-a \
  --machine-type=e2-medium --subnet=resenhax-osasco --tags=resenhax-piloto \
  --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
  --boot-disk-size=30GB --boot-disk-type=pd-standard \
  --no-service-account --no-scopes
gcloud compute instances describe resenhax-piloto --zone=southamerica-east1-a \
  --format='value(networkInterfaces[0].accessConfigs[0].natIP)'
```

O IPv4 exibido é o endpoint WireGuard. Ele é efêmero e pode mudar se a VM for parada e ligada. As regras de acesso externo ficam limitadas ao WireGuard e ao IAP. Confira se sua identidade tem acesso SSH à VM e a permissão `roles/iap.tunnelResourceAccessor` caso o túnel seja recusado.

## Instalar o Resenhax

Envie o pacote de código pelo menu **Upload file** do Cloud Shell. Copie para a VM e abra o SSH.

```bash
gcloud compute scp --tunnel-through-iap --zone=southamerica-east1-a \
  resenhax-piloto-nuvem.tar.gz resenhax-piloto:~/
gcloud compute ssh --tunnel-through-iap --zone=southamerica-east1-a resenhax-piloto
```

Na VM, extraia o pacote em `/opt/resenhax`. Siga o [guia WireGuard a partir da configuração do túnel](ORACLE-WIREGUARD.md#wireguard). Ele cobre Docker, LiveKit, certificado privado, backup restic diário e o teste com o PC anfitrião desligado. Para a primeira validação, use uma comunidade vazia com mensagens e anexos de teste. A restauração do histórico real pode vir depois de verificar o acesso do administrador e os convites.
