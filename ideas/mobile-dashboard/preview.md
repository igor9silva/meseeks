# Painel no Preview do PRO

A rota `/dashboard` usa a sessão do PRO. O Preview é privado e requer acesso à Vercel. No teste, use **Continue anonymously** para criar uma conta fictícia. A conta pertence à sessão daquele navegador. Abra sempre o mesmo endereço da branch, sem navegação privada. Em **Chief of Staff connection**, copie o identificador da conta para o operador do teste.

## Como o Chief recebe uma decisão

O Convex do Preview mantém o estado entre turnos. A dashboard acompanha `mobile:panel` com a sessão do PRO. O chat do Chief não recebe notificações, nem há uma rotina instalada para consultar respostas no início de um turno. Para testar, o operador precisa executar os comandos abaixo com acesso ao projeto e o ID da conta de teste. O ID sozinho não concede acesso.

| Etapa | Quem faz | O que fica salvo |
| --- | --- | --- |
| Pedido | Operador via `mobile:publish` | Tipo, título e texto de uma versão aberta para a conta |
| OK ou comentário | Dashboard via `mobile:respond` | Resposta vinculada à versão. Uma edição posterior reabre a decisão |
| Consulta | Operador via `mobile:inbox` | A leitura devolve a versão atual de cada tipo sem confirmar recebimento |
| Recebimento | Operador via `mobile:advance` | A etapa muda para `received` somente se a versão respondida continuar atual |

O marcador de leitura usa `mobile:mark` e só muda ao tocar em **Mark as seen**. Ele não afeta pedidos em aberto nem confirma respostas.

## Publicação e leitura pelo Chief

Use o terminal autenticado do projeto em `apps/meseeks`. Confirme no Vercel o projeto `ispro/meseeks`, a branch e o commit da PR. Confira se a URL retornada abaixo corresponde ao Convex do Preview e se o tipo é `preview`. Todos os comandos especificam o destino.

```sh
target='isPro:meseeks:preview/painel-iphone-local'
bunx convex run --deployment "$target" --inline-query '({target: process.env.CONVEX_CLOUD_URL, type: process.env.ENV_TYPE})'
```

Defina `owner` com o ID da conta fictícia. Em uma conta nova, antes de carregar exemplos, publique uma proposta.

```sh
bunx convex run --deployment "$target" mobile:publish "{\"owner\":\"$owner\",\"kind\":\"thread-proposal\",\"previous\":null,\"title\":\"Review the cover\",\"body\":\"Compare both color proofs for the catalog.\"}"
```

No celular, dê OK ou comente. Quando aparecer **Awaiting receipt**, a resposta já está no Convex e a página pode ser fechada. Se fechar durante **Saving…**, reabra no mesmo navegador para retomar o envio. Uma edição da proposta invalida o OK. A aba **Changes** só avança com **Mark as seen**. O catálogo não grava decisões.

No turno seguinte, consulte a fila. Confira `kind`, `version`, `title`, `body`, `decision` e `comment`. Para confirmar o recebimento de uma resposta com `stage` igual a `waiting`, defina `id` com o `_id` da versão lida e rode o segundo comando.

```sh
bunx convex run --deployment "$target" mobile:inbox "{\"owner\":\"$owner\"}"
bunx convex run --deployment "$target" mobile:advance "{\"owner\":\"$owner\",\"id\":\"$id\",\"stage\":\"received\"}"
```

O painel mostra **Received by the Chief of Staff**. A confirmação repetida é idempotente. Se a versão mudar, consulte a fila novamente antes de confirmar. Para devolver uma revisão, publique com `previous` igual ao ID da versão atual do mesmo tipo. Os estados `running`, `failed` e `done` são simulações manuais e não acionam serviços externos.

## Limites e verificação

- Um pedido atual por tipo e conta. Uma nova publicação do mesmo tipo substitui o pedido atual. O histórico mostra até 30 versões por tipo e o painel exibe as 50 mudanças mais recentes após o marcador.
- Use dados fictícios. Só `thread-proposal` e `email-review` aceitam publicação pelo operador. O modelo, o remetente, o trecho e o artigo vêm de exemplos locais. A opção **Load examples** cria apenas os cartões iniciais de uma conta sem pedidos.
- A agenda e as tarefas em **Changes** partem de eventos de exemplo. Seus detalhes são fictícios e definidos na interface. O catálogo usa os mesmos componentes com estado local. Para comparar a agenda de cinco semanas com a versão de um dia, selecione **Catalog → calendar → Compare**. A data simulada é 6 de abril de 2027. Em telas estreitas, **Today → Free day** mantém hoje visível mesmo sem compromissos.
- As funções do operador são internas. Não há monitoramento automático de conversas. A sessão de teste não representa uma aprovação de Igor.
- Para validar em rede celular, desligue o Wi-Fi no iPhone e abra o endereço HTTPS da branch no Safari. Verifique a entrada na Vercel e no PRO, a persistência após fechar a aba e a confirmação do Chief ao reabrir. A emulação não verifica essas condições físicas.

## Regressão de rolagem

Com a interface local em `http://localhost:4217` conectada exclusivamente ao Convex do Preview verificado, execute `node ideas/mobile-dashboard/preview-smoke.cjs` na raiz. O teste usa Playwright com Chromium e WebKit. Cria duas sessões anônimas de teste, percorre **Changes** até o último item, verifica o marcador manual, a troca de tema e o isolamento do catálogo. No Chromium usa um gesto de toque. No WebKit emulado usa Page Down. A variável opcional `EVIDENCE` aponta para uma pasta existente onde salvar capturas.
