# Sons do Resenhax

O botão de alto-falante no cabeçalho abre **Sons do aplicativo**. As mudanças afetam somente quem ajustou e são salvas automaticamente.

- **Sons dos botões:** um clique suave ao acionar botões pelo mouse ou teclado. Controles desativados não fazem som.
- **Entrada na call:** aviso curto de chegada. Para os outros participantes, aparece também o apelido de quem entrou.
- **Saída da call:** aviso diferente, acompanhado do apelido para quem permaneceu na sala.
- **Volume dos sons:** independente do volume da call e do volume individual de cada participante.
- **Ativar sons do aplicativo:** desliga todos os efeitos. Os sons de botões e os avisos da call também podem ser ligados ou desligados separadamente.
- **Testar clique/entrada/saída:** permite conferir os três efeitos no volume escolhido.

Ao silenciar o áudio da chamada, os avisos sonoros de entrada e saída também ficam silenciosos. O aviso visual com o apelido continua funcionando. Entradas e saídas de outras salas não produzem avisos.

As pessoas que já estavam na call quando você entra não geram uma sequência de avisos. A reconexão não anuncia novamente os participantes existentes. Cliques rápidos têm um intervalo mínimo de 70 ms, e os avisos da call usam uma fila curta para evitar sobreposição excessiva.

No Windows, as preferências ficam em `sons.json`, na pasta de dados do aplicativo, para continuarem disponíveis ao reabrir ou trocar de servidor. No navegador, ficam no armazenamento local da origem atual. O aplicativo respeita o volume do sistema e não altera configurações do Windows.

## Arquivos e criação

Os três efeitos foram gerados originalmente com o plugin Sound. A direção foi um clique aquático e discreto, um sinal ascendente para entrada e um descendente para saída, sem voz, música ou sons reconhecíveis de outros aplicativos.

O aplicativo usa cópias mono PCM de 24 kHz, normalizadas com margem de pico e pequenos fades nas pontas. Os arquivos somam aproximadamente 82 kB. Os WAVs originais e os arquivos de continuação foram preservados fora do repositório; o pacote contém somente as cópias usadas pelo aplicativo.

Os efeitos são pré-carregados após uma interação do usuário e reutilizados pelo Web Audio. A reprodução não passa pela faixa do microfone. Ao compartilhar o áudio geral do PC, o som do aplicativo pode ser capturado junto, assim como os demais sons do computador.

## Verificar

`node tests/sounds.mjs` verifica, com dois clientes isolados, a reprodução dos efeitos, o apelido nos avisos, os controles de volume e silêncio e a persistência das opções. `node tests/desktop.mjs` também verifica as preferências após reabrir o aplicativo Windows. Os testes usam mídia sintética e saída silenciada no sistema.
