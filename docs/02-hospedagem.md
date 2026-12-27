# Onde hospedar o Resenhax

Grupo de até dez pessoas no Brasil, com clientes Windows. Os valores anunciados servem para escolher o primeiro teste. Consulte a oferta para a sua conta e região antes de provisionar.

## Minha escolha

**Primeiro, tentaria a Oracle Cloud Always Free em São Paulo ou Vinhedo.** Uma VM Linux Ampere A1 com 2 OCPUs, 12 GB de RAM e 50 GB de disco pode rodar o servidor do Resenhax, o LiveKit e o WireGuard. A VM inicia os serviços automaticamente. Cada pessoa usa o Resenhax no Windows e recebe uma configuração própria da VPN. A região inicial, a capacidade de provisionamento e o selo Always Free determinam a disponibilidade. A documentação ainda descreve cadastro com CPF, mas há relatos recentes de que o formulário brasileiro exige CNPJ em algumas tentativas. Vale confirmar na própria conta. [Regiões da Oracle](https://docs.oracle.com/en-us/iaas/Content/General/Concepts/regions.htm) · [Cadastro oficial](https://docs.oracle.com/en-us/iaas/Content/GSG/Tasks/signingup_topic-Sign_Up_for_Free_Oracle_Cloud_Promotion.htm) · [Relato de cadastro](https://www.reclameaqui.com.br/oracle-do-brasil/nao-consigo-me-cadastrar-no-oracle-cloud-free-tier-no-brasil-como-pessoa-fisica_lZx9avuJcghWgzpy/)

### Como manter a chamada na VPN

- **WireGuard na VM Linux.** O servidor recebe voz e tela pela interface da VPN. Cada membro se conecta diretamente à mesma VM, então o computador que hospedava em casa pode ficar desligado. O convite HTTPS do Resenhax dá acesso ao chat. O recurso atual de descoberta automática serve para Radmin, então na VPN nova use um endereço fixo em **Trocar servidor**. [Clientes oficiais do WireGuard](https://www.wireguard.com/install/)
- **Radmin na rede atual.** Para preservar o mesmo grupo e a descoberta, a alternativa é uma VPS Windows onde o Radmin e o host do Resenhax rodem juntos. O Radmin lista Windows nos requisitos. Não encontrei uma VPS Windows gratuita permanente adequada para esse uso. É preciso testar o driver na VPS e garantir que a hospedagem volte após reiniciar, inclusive sem uma sessão RDP aberta. A opção atual **Hospedar ao entrar no Windows** depende de logon. [Requisitos do Radmin](https://www.radmin-vpn.com/help/) · [Exemplo de VPS Windows em São Paulo](https://minivps.com.br/windows/brasil/)
- **Transição.** Subir só o chat e os arquivos deixa o acesso ao histórico independente do PC, mas alguém ainda precisa hospedar o LiveKit para a call funcionar. O Compose atual configura a mídia pela internet. Para garantir mídia pela VPN, o LiveKit precisa anunciar o endereço da interface VPN, ter UDP/TCP de mídia liberados apenas nela e passar em um teste de ICE a partir de dois computadores. [Guia de implantação e rede do LiveKit](https://docs.livekit.io/transport/self-hosting/deployment/)

### Piloto sem a Oracle

**Primeira escolha para o teste: Google Cloud Compute Engine em Osasco (`southamerica-east1`).** Novas contas elegíveis podem usar até US$ 300 por 90 dias, ou até consumir o crédito. O teste não gera cobrança enquanto a conta permanecer na modalidade de avaliação. A VM em São Paulo, o disco, o IPv4 externo e a transferência são itens a acompanhar no saldo. A cota permanente do E2 Micro vale apenas em regiões específicas dos EUA e inclui 1 GB mensal de saída, pouco para tela. [Condições do teste e cotas](https://docs.cloud.google.com/free/docs/free-cloud-features?hl=pt-BR) · [Regiões E2](https://docs.cloud.google.com/compute/docs/regions-zones?hl=pt-BR) · [Rede e IPv4](https://cloud.google.com/vpc/network-pricing)

1. Com o teste ativo, crie um projeto para o piloto e uma VM **Ubuntu 24.04 LTS x86-64, e2-medium, 4 GiB de RAM, disco persistente de 30 GB, provisionamento padrão e IPv4 externo**. A E2 Medium tem dois vCPUs compartilhados. Para o ensaio inicial, use uma chamada de voz e uma transmissão por vez. [Especificações E2](https://docs.cloud.google.com/compute/docs/general-purpose-machines)
2. Use uma regra de entrada **UDP 51820** com tag aplicada só à VM. Restrinja o SSH ao IP da administração. Mantenha HTTPS e as portas de mídia dentro da VPN. Reaproveite o [guia WireGuard](../deploy/ORACLE-WIREGUARD.md#wireguard) a partir da seção WireGuard. O endpoint dos clientes usa o IPv4 externo da nova VM. Com um IP efêmero, confira o endereço depois de parar e ligar a instância. [Regras de firewall da VPC](https://docs.cloud.google.com/firewall/docs/using-firewalls)
3. Ative o backup diário em um bucket privado externo ao projeto da VM. Teste um backup e uma restauração antes de depender do servidor. Mantenha uma cópia externa antes de consumir o crédito ou chegar ao fim do teste. Reinicie a VM e faça a call em dois PCs com o PC anfitrião antigo desligado.

**Segunda escolha: AWS EC2 em São Paulo (`sa-east-1`).** Conta nova elegível no plano Free recebe US$ 100 iniciais e pode ganhar até US$ 100 adicionais. O teste dura até seis meses ou até esgotar os créditos. Teste com **t4g.small, Ubuntu ARM64 e volume gp3**, desde que o Console confirme a elegibilidade dos recursos na região. A memória de 2 GiB deixa menos margem para construir a imagem e atender chamadas que a configuração do Google. [Plano gratuito da AWS](https://aws.amazon.com/free/) · [Instâncias e volumes elegíveis](https://docs.aws.amazon.com/pt_br/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) · [Tipos por região](https://docs.aws.amazon.com/ec2/latest/instancetypes/ec2-instance-regions.html)

**Terceira opção: Akamai Cloud em São Paulo.** Novos clientes podem usar a promoção de US$ 100 por 60 dias, conforme elegibilidade. Use apenas se aceitar acompanhar a cobrança, pois excedentes da promoção são faturados. [Promoção e condições](https://www.akamai.com/lp/free-credit-100) · [Regiões](https://techdocs.akamai.com/cloud-computing/docs/how-to-choose-a-data-center)

Os três caminhos acima usam créditos promocionais. A pesquisa não confirmou uma segunda VM gratuita permanente no Brasil com capacidade, disco e banda adequados para o grupo.

Se não houver vaga, faria um teste curto na **Akamai de São Paulo**, por hora. Confirmada a qualidade da chamada em redes diferentes, compararia o valor mensal com o de uma **VPS Locaweb de 4 GB**. Para voz com poucas câmeras, a de 2 GB também merece um teste. Eu evitaria pagar dois anos adiantados antes de um teste com a turma.

| Serviço | Preço de referência | O que inclui | Quando escolher |
|---|---|---|---|
| [Oracle Cloud Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) | **R$ 0** dentro das cotas | Ampere A1 com 1.500 OCPU-h e 9.000 GB-h de memória por mês, equivalentes a 2 OCPUs e 12 GB contínuos. 200 GB de volumes e 10 TB de saída mensal compartilhados na conta. | Primeira opção para o grupo. Pode faltar capacidade. A Oracle pode recolher máquinas que atendam aos critérios de ociosidade por sete dias. |
| [Akamai Linode em São Paulo](https://techdocs.akamai.com/cloud-computing/docs/how-to-choose-a-data-center) | [US$ 0,025/h, teto de US$ 16,80/mês](https://api.linode.com/v4/linode/types/g6-standard-1) | Shared 2 GB, 1 vCPU, 2.000 GB de transferência no plano. O preço vem da entrada regional br-gru na API. | Teste de 8 h por cerca de US$ 0,20 de máquina, antes de extras e impostos. A [cobrança continua se a VM estiver desligada](https://techdocs.akamai.com/cloud-computing/docs/understanding-how-billing-works). Após copiar os dados, é preciso excluir a instância de teste para encerrar a cobrança dela. |
| [Locaweb VPS Linux](https://www.locaweb.com.br/servidor-vps/) | **2 GB por R$ 21,90/mês** ou **4 GB por R$ 32,90/mês** equivalentes em 24 meses | 2 vCPUs, 60 ou 70 GB SSD, transferência anunciada como ilimitada. O total inicial equivale a R$ 525,60 ou R$ 789,60. | Servidor no Brasil com preço em reais. Renovação anunciada de R$ 31,92 ou R$ 63,92/mês. Confirmar limites de rede, UDP e uso de mídia. |
| [Hostinger KVM 1](https://www.hostinger.com/br/servidor-vps) | **R$ 29,99/mês** equivalentes em 24 meses | 1 vCPU, 4 GB de RAM, 50 GB NVMe e 4 TB de banda. A oferta soma R$ 719,76 no período. | Outra opção com preço em reais, se houver localização brasileira no pedido. Renovação de R$ 59,99/mês pelo mesmo período. |
| [LiveKit Cloud Build](https://docs.livekit.io/deploy/admin/quotas-and-limits/) | **Grátis até 5.000 minutos de participante e 50 GB de saída por mês** | Serviço gerenciado só para a mídia. Ainda é necessário hospedar as contas, o chat e as fotos. | Bom para uma sessão de avaliação. Uma cota pode acabar bem antes da outra. No Build o serviço limita novas operações quando a cota é atingida. |
| [Google Cloud e2-micro](https://docs.cloud.google.com/free/docs/free-cloud-features) | **Computação grátis dentro da cota** | VM nos EUA, 30 GB-mês de disco padrão e 1 GB mensal de saída. Confira a cobrança de rede e IPv4. | Pode testar chat leve. A saída incluída é curta para tela e anexos no Brasil. |
| [Render Free](https://render.com/docs/free) | **Grátis dentro da cota** | O serviço suspende após 15 minutos sem tráfego e o plano gratuito tem disco efêmero. | Útil para demonstração. O banco SQLite e os arquivos precisam de outro armazenamento persistente. |

Os preços promocionais podem mudar. Considere o custo de domínio, backups externos, eventuais impostos, câmbio e excedentes. A conta gratuita da Oracle pode exigir [verificação de identidade e cartão](https://www.oracle.com/cloud/free/faq/). Créditos promocionais têm prazo. Use apenas os recursos marcados como Always Free se quiser manter a meta de custo zero.

## Arquivos e backup

- **Dados na VM.** O volume persistente do Compose guarda o SQLite com histórico, perfis, figurinhas, imagens, anexos, gravações de voz e sons da mesa. Os documentos aceitos hoje têm limite de 10 MiB. Enviar MP4 ou WebM no chat exige implementar suporte a vídeo. Os MP3 e WAV temporários da fila do DJ ficam em memória.
- **Cópia externa.** A primeira versão pode gerar uma cópia consistente diária do SQLite, guardar a configuração separadamente, enviar as cópias criptografadas a um bucket privado e testar a restauração em um volume isolado. O R2 Standard tem 10 GB-mês gratuitos e cotas de operações. Retenção e tamanho devem ser medidos para acompanhar o consumo. A Oracle também permite até cinco backups de volume Always Free na conta. [Preços do R2](https://developers.cloudflare.com/r2/pricing/#free-tier) · [Cotas de backup da Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
- **Migração.** Restaure uma cópia do servidor atual primeiro em um ambiente separado. Ao trocar do Radmin para HTTPS com outro endereço, as identidades dos dispositivos e cookies de sessão mudam. Valide a recuperação do administrador e os convites antes de mover a comunidade. O [guia do Compose](../deploy/README.md) tem os procedimentos manuais atuais.

## Quanto tráfego uma chamada consome

O Brasa usa o LiveKit como [servidor de encaminhamento de mídia ou SFU](https://docs.livekit.io/reference/internals/livekit-sfu/). Cada pessoa publica seu áudio e, quando desejar, câmera ou tela. O servidor envia cada faixa aos demais. Quem está jogando evita enviar uma cópia independente da câmera para cada amigo.

Exemplo de **12 encontros mensais de 2 horas**, com todos conectados durante toda a sessão. Cada microfone ativo envia em média 0,04 Mbit/s, cada vídeo 1 Mbit/s e todo mundo recebe os fluxos dos outros.

| Pessoas | Minutos de participante | Só voz | Voz e uma câmera | Voz e todas as câmeras |
|---|---:|---:|---:|---:|
| 4 | 5.760 | 5,2 GB | 37,6 GB | 134,8 GB |
| 6 | 8.640 | 13,0 GB | 67,0 GB | 337,0 GB |
| 10 | 14.400 | 38,9 GB | 136,1 GB | 1.010,9 GB |

A estimativa de saída, em GB decimais, é `(pessoas − 1) × (0,04 × pessoas + 1 × câmeras) × horas × 0,45`. A conta ignora overhead, retransmissões, redução de qualidade, silêncio e outras otimizações. Uma tela de 2 Mbit/s adicional vista pelos outros nove participantes durante 24 horas acrescentaria cerca de 194 GB. O teste real deve medir o consumo durante uma partida.

Com dez pessoas, **5.000 minutos de participante cobrem cerca de 8 h 20 min de sala**. Se as dez câmeras estiverem ativas com essas taxas, a cota de 50 GB pode terminar em aproximadamente 1 h 11 min. O vídeo de todos ao mesmo tempo pode exigir 93,6 Mbit/s de saída da VM antes da sobrecarga de rede. Para esse cenário, confira a velocidade sustentada e a CPU, além da franquia. Os dois limites dizem respeito ao serviço gerenciado. Na instalação própria vale a franquia do provedor da VM.

## Resultado do teste local com dez contas

No Windows, dez clientes isolados entraram na mesma sala do LiveKit. Cada um recebeu e reproduziu nove faixas de áudio. Ao ligar uma câmera simulada, os nove destinatários receberam vídeo. O primeiro teste mostrou que a grade deixava um participante parcialmente oculto e que a reprodução de vídeo não foi confirmada para todos. Após o ajuste de layout o teste completo passou. Ainda falta validar dez câmeras simultâneas e o desempenho na internet com a turma jogando.

## Antes de chamar o grupo

1. Escolha a região comparando conversas reais em duas redes residenciais e uma conexão móvel. Meça cortes de voz, perda de pacotes e impacto no jogo. Nenhuma medição de latência de provedor foi feita nesta etapa.
2. Comece com áudio, ligue uma câmera e depois todas. Acompanhe CPU, memória e saída de dados. Confirme o desempenho antes de contratar por prazo longo.
3. O modelo de implantação usa HTTPS, WSS e [WebRTC por UDP com alternativa TCP](https://docs.livekit.io/transport/self-hosting/ports-firewall/). Se alguém não conseguir conectar em uma rede restrita, o próximo teste é [TURN/TLS](https://docs.livekit.io/transport/self-hosting/vm/), com endereço, certificado e porta próprios. O modelo atual não inclui esse retransmissor.
4. Faça uma cópia externa do banco e teste a restauração. Alguém que administrar a máquina poderá ler mensagens e fotos. O app controla a entrada por convite, sem criptografia ponta a ponta nesta versão.

A comparação prioriza o custo e a simplicidade de uma comunidade pequena. Os anúncios de memória e tráfego não garantem uma quantidade de usuários simultâneos.
