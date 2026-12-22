# Onde hospedar o Brasa

**Preços consultados em 22 de dezembro de 2026** · Grupo de até dez pessoas no Brasil, com Windows. As estimativas abaixo são para escolher o primeiro teste. Não há uma máquina reservada nem cobranças iniciadas.

## Minha escolha

**Primeiro, tentaria a Oracle Cloud Always Free em São Paulo ou Vinhedo.** Usaria uma única máquina Ampere A1 com 2 OCPUs, 12 GB de RAM e um disco de 50 GB. Ela pode executar o chat, o banco e as chamadas. Os dois centros de dados brasileiros aparecem na [lista de regiões da Oracle](https://www.oracle.com/br/cloud/public-cloud-regions/). A oferta depende da região inicial da conta, da capacidade e da indicação de gratuidade no painel. Confira isso antes de criar recursos.

Se não houver vaga, faria um teste curto na **Akamai de São Paulo**, por hora. Confirmada a qualidade da chamada em redes diferentes, compararia o valor mensal com o de uma **VPS Locaweb de 4 GB**. Para voz com poucas câmeras, a de 2 GB também merece um teste. Eu evitaria pagar dois anos adiantados antes de um teste com a turma.

| Serviço | Preço de referência | O que inclui | Quando escolher |
|---|---|---|---|
| [Oracle Cloud Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) | **R$ 0** dentro das cotas | Ampere A1 com 1.500 OCPU-h e 9.000 GB-h de memória por mês, equivalentes a 2 OCPUs e 12 GB contínuos. 200 GB de volumes e 10 TB de saída mensal compartilhados na conta. | Primeira opção para o grupo. Pode faltar capacidade. A Oracle pode recolher máquinas que atendam aos critérios de ociosidade por sete dias. |
| [Akamai Linode em São Paulo](https://techdocs.akamai.com/cloud-computing/docs/how-to-choose-a-data-center) | [US$ 0,025/h, teto de US$ 16,80/mês](https://api.linode.com/v4/linode/types/g6-standard-1) | Shared 2 GB, 1 vCPU, 2.000 GB de transferência no plano. O preço vem da entrada regional br-gru na API. | Teste de 8 h por cerca de US$ 0,20 de máquina, antes de extras e impostos. A [cobrança continua se a VM estiver desligada](https://techdocs.akamai.com/cloud-computing/docs/understanding-how-billing-works). Após copiar os dados, é preciso excluir a instância de teste para encerrar a cobrança dela. |
| [Locaweb VPS Linux](https://www.locaweb.com.br/servidor-vps/) | **2 GB por R$ 21,90/mês** ou **4 GB por R$ 32,90/mês** equivalentes em 24 meses | 2 vCPUs, 60 ou 70 GB SSD, transferência anunciada como ilimitada. O total inicial equivale a R$ 525,60 ou R$ 789,60. | Servidor no Brasil com preço em reais. Renovação anunciada de R$ 31,92 ou R$ 63,92/mês. Confirmar limites de rede, UDP e uso de mídia. |
| [Hostinger KVM 1](https://www.hostinger.com/br/servidor-vps) | **R$ 29,99/mês** equivalentes em 24 meses | 1 vCPU, 4 GB de RAM, 50 GB NVMe e 4 TB de banda. A oferta soma R$ 719,76 no período. | Outra opção com preço em reais, se houver localização brasileira no pedido. Renovação de R$ 59,99/mês pelo mesmo período. |
| [LiveKit Cloud Build](https://docs.livekit.io/deploy/admin/quotas-and-limits/) | **Grátis até 5.000 minutos de participante e 50 GB de saída por mês** | Serviço gerenciado só para a mídia. Ainda é necessário hospedar as contas, o chat e as fotos. | Bom para uma sessão de avaliação. Uma cota pode acabar bem antes da outra. No Build o serviço limita novas operações quando a cota é atingida. |

Os preços promocionais podem mudar. Considere o custo de domínio, backups externos, eventuais impostos, câmbio e excedentes. A conta gratuita da Oracle pode exigir [verificação de identidade e cartão](https://www.oracle.com/cloud/free/faq/). Créditos promocionais têm prazo. Use apenas os recursos marcados como Always Free se quiser manter a meta de custo zero.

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
