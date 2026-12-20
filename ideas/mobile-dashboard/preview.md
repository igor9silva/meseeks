# Painel no Preview do PRO

A rota `/painel` usa a sessão do PRO. O Preview é privado e requer acesso à Vercel. No teste, use **Continue anonymously** para criar uma conta fictícia. A conta pertence à sessão daquele navegador. Abra sempre o mesmo endereço da branch, sem navegação privada. Em **Conexão com o Chief**, copie o identificador da conta para o operador do teste.

## Publicação e leitura pelo Chief

Use o terminal autenticado do projeto em `apps/meseeks`. Confirme no Vercel o projeto `ispro/meseeks`, a branch e o commit da PR. Confira se a URL retornada abaixo corresponde ao Convex do Preview e se o tipo é `preview`. Todos os comandos especificam o destino.

```sh
target='isPro:meseeks:preview/painel-iphone-local'
bunx convex run --deployment "$target" --inline-query '({target: process.env.CONVEX_CLOUD_URL, type: process.env.ENV_TYPE})'
```

Defina `owner` com o ID da conta fictícia. Em uma conta nova, antes de carregar exemplos, publique uma proposta.

```sh
bunx convex run --deployment "$target" mobile:publish "{\"owner\":\"$owner\",\"kind\":\"thread-proposal\",\"previous\":null,\"title\":\"Revisar a capa\",\"body\":\"Compare as duas provas de cor do catálogo.\"}"
```

No celular, dê OK ou comente. Quando aparecer **Aguardando recebimento**, a resposta já está no Convex e a página pode ser fechada. Se fechar durante **Salvando…**, reabra no mesmo navegador para retomar o envio. Uma edição da proposta invalida o OK. A aba **Mudanças** só avança com **Vi até aqui**. O catálogo não grava decisões.

No turno seguinte, consulte a fila. Confira `kind`, `version`, `title`, `body`, `decision` e `comment`. Para confirmar o recebimento de uma resposta com `stage` igual a `waiting`, defina `id` com o `_id` da versão lida e rode o segundo comando.

```sh
bunx convex run --deployment "$target" mobile:inbox "{\"owner\":\"$owner\"}"
bunx convex run --deployment "$target" mobile:advance "{\"owner\":\"$owner\",\"id\":\"$id\",\"stage\":\"received\"}"
```

O painel mostra **Recebido pelo Chief of Staff**. A confirmação repetida é idempotente. Se a versão mudar, consulte a fila novamente antes de confirmar. Para devolver uma revisão, publique com `previous` igual ao ID da versão atual do mesmo tipo. Os estados `running`, `failed` e `done` são simulações manuais e não acionam serviços externos.

## Limites e verificação

- Um pedido atual por tipo e conta. Uma nova publicação do mesmo tipo substitui o pedido atual. O histórico mostra até 30 versões por tipo e o painel exibe as 50 mudanças mais recentes após o marcador.
- Use dados fictícios. O exemplo de e-mail tem remetente, trecho e artigo fixos. A opção **Carregar exemplos** cria apenas os cartões iniciais de uma conta sem pedidos.
- As funções do operador são internas. Não há monitoramento automático de conversas. A sessão de teste não representa uma aprovação de Igor.
- Para validar em rede celular, desligue o Wi-Fi no iPhone e abra o endereço HTTPS da branch no Safari. Verifique a entrada na Vercel e no PRO, a persistência após fechar a aba e a confirmação do Chief ao reabrir. A emulação não verifica essas condições físicas.
