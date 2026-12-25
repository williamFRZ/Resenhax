# Referências para assistir YouTube em grupo no Resenhax

Recomendação para o próximo protótipo. Use a IFrame Player API oficial para cada PC reproduzir o mesmo vídeo e o WebSocket do Resenhax para distribuir a linha do tempo da sala. Assim o anfitrião envia o estado da reprodução pela VPN. O vídeo é servido pelo YouTube a cada espectador. [Referência oficial do player](https://developers.google.com/youtube/iframe_api_reference).

| Repositório | O que aproveitar | Encaixe no Resenhax |
| --- | --- | --- |
| [playercn](https://github.com/ttherealdev/playercn#how-synchronisation-works) | Estado por sala, relógios estimados por ida e volta, revisões ordenadas e correção de atraso | Melhor referência para a sincronização. O produto inteiro requer Next.js, Rust, Redis e PostgreSQL. Para o Resenhax basta implementar a lógica no servidor Node existente. |
| [ytsync](https://github.com/manish-850/ytsync) | Estado determinado pelo servidor, correção de atraso e permissões de reprodução | Referência próxima do fluxo React e Node. Avaliar somente a sincronização de links colados. A busca usa componentes adicionais que o protótipo dispensa. |
| [WatchParty](https://github.com/howardchung/watchparty) | Sala com pausa, avanço e reprodução de links do YouTube. Código sob licença MIT | Melhor referência de interface. Tem recursos extras, como navegador virtual, que exigiriam infraestrutura fora do escopo. |
| [SyncTube](https://github.com/RblSb/SyncTube) | Serviço de visualização sincronizada com chat e fila compartilhada | Boa referência para manter o fluxo simples. O serviço é de um canal e usaria um processo separado se implantado inteiro. |

## Como evitar os problemas da versão anterior

1. Use um único player por cliente e aguarde `onReady`. Após reconexão ou entrada na sala, envie o estado atual do vídeo e sua posição calculada.
2. Coloque o servidor no controle da linha do tempo. Guarde vídeo, posição inicial, instante de início, estado de pausa e revisão. Restrinja as alterações a quem iniciou a sessão ou a quem recebeu o controle.
3. Compare a posição informada pelo player com a posição esperada. Corrija desvios perceptíveis depois de confirmar que o player saiu do buffering. Faça ajustes pela velocidade apenas nas taxas disponíveis no player. Evite um avanço forçado a cada intervalo, pois pode reabrir o buffering.
4. Mostre **Iniciar reprodução** quando o navegador bloquear autoplay. Trate no player os erros de incorporação, vídeo indisponível e identificação do cliente. Verifique em Electron se a origem de referência chega ao YouTube, inclusive atrás do Radmin. [Eventos e erros oficiais do player](https://developers.google.com/youtube/iframe_api_reference#Events).
5. Teste em dois PCs com atraso variável. Casos mínimos incluem entrada depois do início, pausa, avanço, reconexão, buffering de um único espectador, autoplay bloqueado e vídeo que não permite incorporação.

Pesquisa de arquitetura e documentação. As alternativas ainda precisam de um ensaio de reprodução no Electron e na rede da turma antes da integração.
