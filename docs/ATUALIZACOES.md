# Atualizar o Resenhax no Windows

O botão de atualização fica no canto superior direito. O aplicativo consulta as releases públicas do repositório ao abrir e a cada minuto. Uma versão mais nova habilita o botão. A lista inclui prévias publicadas.

Abra **O que há de novo?** para ler as notas da versão instalada. Quando houver uma atualização, use **Disponível** para ler as novidades e correções antes de instalar. As notas da build continuam acessíveis sem conexão com o GitHub.

A confirmação mostra a versão e acompanha o tema claro ou escuro do aplicativo. Depois de confirmar, a barra de progresso mostra o download e a preparação da nova versão.

Com sua confirmação, o Resenhax baixa o pacote, confere o hash SHA-256 publicado pelo GitHub e prepara a versão em uma pasta separada. Depois de fechar, ele troca os arquivos e volta pelo mesmo executável em `%APPDATA%\Brasa\Aplicativo\Resenhax.exe`. O Windows ainda pode pedir permissão na primeira abertura desse caminho. O histórico, o perfil e as configurações continuam na mesma pasta de dados. Se você estiver em uma chamada, o aplicativo tenta voltar à mesma sala após reiniciar.

Para disponibilizar uma atualização, publique uma release com tag `v<versão>`, mantenha o mesmo número em `package.json` e anexe `Resenhax-<versão>-Windows-x64.zip`. Por exemplo, a versão `0.4.0-beta.4` usa a tag `v0.4.0-beta.4` e o arquivo `Resenhax-0.4.0-beta.4-Windows-x64.zip`. O GitHub precisa retornar o digest do ZIP na API de releases. Rascunhos e pacotes sem digest ficam fora da seleção.

Antes de empacotar, escreva as notas daquela versão em `desktop/release-notes.md`. Use títulos como **Novidades**, **Melhorias** e **Correções** conforme o conteúdo da release. Cole o mesmo texto no corpo da release do GitHub. O app usa esse corpo para mostrar a versão disponível.

Quem ainda usa uma versão sem o botão instala esta versão manualmente uma vez. As versões posteriores podem ser instaladas pelo aplicativo.
