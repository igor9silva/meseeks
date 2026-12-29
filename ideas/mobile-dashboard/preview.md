# Painel no Preview do PRO

A rota `/dashboard` usa a sessão do PRO. O Preview é privado e requer acesso à Vercel. No teste, use **Continue anonymously** para criar uma conta fictícia. A conta pertence à sessão daquele navegador. Abra sempre o mesmo endereço da branch, sem navegação privada. Em **Chief of Staff connection**, copie o identificador da conta para o operador do teste.

## Atalho no iPhone

No Safari, abra `/dashboard` no endereço da branch. Depois de passar pelo login, confira que o painel carregou. Use **Compartilhar → Adicionar à Tela de Início** e confirme o nome **Dashboard**. Se houver a opção de abrir como app, deixe-a ligada. Abra o novo ícone e confira se volta a **Decisions**. Se já tinha um ícone que abria a página inicial do Meseeks, mantenha-o até verificar o novo.

O atalho usa seu próprio manifesto e abre `/dashboard`. O Meseeks continua abrindo `/` e o Translate continua abrindo `/translate`. O atalho pode solicitar login novamente. Compare o identificador em **Chief of Staff connection** antes de esperar os mesmos cartões em duas sessões anônimas.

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

Use o terminal autenticado do projeto em `apps/meseeks`. Confirme na Vercel o projeto `ispro/meseeks`, a branch e o commit da PR. A consulta abaixo deve retornar `true` nos três campos antes de testar. Não coloque URLs físicas, identificadores de conta ou respostas da fila em commits, comentários ou capturas públicas.

```sh
target='isPro:meseeks:preview/painel-iphone-local'
bunx convex run --deployment "$target" --inline-query '({preview:process.env.ENV_TYPE==="preview",simulationBound:!!process.env.CONVEX_CLOUD_URL && process.env.MOBILE_SIMULATION_CLOUD===process.env.CONVEX_CLOUD_URL,privateAbsent:process.env.MOBILE_PRIVATE_CLOUD===undefined && process.env.MOBILE_PRIVATE_OWNER===undefined && process.env.MOBILE_PRIVATE_SUBJECT===undefined})'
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

O primeiro OK ou comentário pode manter o ID do pedido. Se a resposta chegar entre a leitura e a publicação, `mobile:publish` recusa a revisão com `Acknowledge the current response`. Releia `mobile:inbox`, examine o conteúdo, confirme a versão respondida e só então publique a revisão. Se a publicação já tiver vencido a corrida, a resposta à versão antiga será recusada. Após perda de conexão, consulte a fila antes de repetir uma publicação. Repetir o mesmo `previous` não cria uma versão duplicada.

## Ativação privada futura

Esta PR mantém apenas a simulação ativa. A configuração pertence ao servidor Convex. A interface e a API exigem Preview. Produção, DEV, destino ausente ou divergente e modos simultâneos ficam bloqueados.

| Modo | Configuração exclusiva no servidor |
| --- | --- |
| Simulação da PR | `ENV_TYPE=preview` e `MOBILE_SIMULATION_CLOUD` igual a `CONVEX_CLOUD_URL`. As três variáveis privadas precisam estar ausentes. |
| Privado | Em outro banco limpo e persistente, `ENV_TYPE=preview`, `MOBILE_PRIVATE_CLOUD` igual a `CONVEX_CLOUD_URL`, `MOBILE_PRIVATE_OWNER` com o ID do usuário PRO e `MOBILE_PRIVATE_SUBJECT` com o ID correspondente do Better Auth. A variável de simulação precisa estar ausente. |

1. Após aprovação, preparar o destino privado separado e o login do PRO nesse destino. Não reutilizar o banco da simulação, copiar tabelas ou importar sessões, respostas, marcadores ou rascunhos. Não alterar a URL gerenciada pelo Convex.
2. Vincular uma única conta PRO com e-mail verificado à identidade Google do Better Auth. O servidor confere o vínculo nos dois sentidos e recusa a identidade anônima. A dashboard também verifica o titular e a validade da sessão. As chamadas internas do Chief validam o destinatário sem usar o cookie do navegador.
3. Antes de usar decisões reais, testar com conteúdo fictício em duas sessões novas do mesmo usuário e uma segunda conta. Conferir fila inicial vazia, persistência de resposta e marcador após novo login, recusa da segunda conta e recibo pelo Chief. Validar o iPhone fora do Wi-Fi.

Os registros de teste continuam sem `privateSubject`. Consultas, alterações por ID, marcadores e rascunhos privados usam um espaço separado. O catálogo mantém exemplos locais nos dois modos. O modo privado bloqueia `loadExamples` e omite o conteúdo fictício dos pedidos. Os metadados reais, o envio automático ao Chief e as ações externas continuam fora desta entrega.

## Limites e verificação

- Um pedido atual por tipo e conta. Uma resposta em espera impede a substituição pelo Chief até o recibo. O histórico mostra até 30 versões por tipo e o painel exibe as 50 mudanças mais recentes após o marcador.
- Use dados fictícios. Só `thread-proposal` e `email-review` aceitam publicação pelo operador. O modelo, o remetente, o trecho e o artigo vêm de exemplos locais. A opção **Load examples** cria apenas os cartões iniciais de uma conta sem pedidos.
- A agenda e as tarefas em **Changes** partem de eventos de exemplo. Seus detalhes são fictícios e definidos na interface. O catálogo usa os mesmos componentes com estado local. Para comparar a agenda de cinco semanas com a versão de um dia, selecione **Catalog → calendar → Compare**. A data simulada é 6 de abril de 2027. Em telas estreitas, **Today → Free day** mantém hoje visível mesmo sem compromissos.
- As funções do operador são internas. Não há monitoramento automático de conversas. A sessão de teste não representa uma aprovação de Igor.
- Para validar em rede celular, desligue o Wi-Fi no iPhone e abra o endereço HTTPS da branch no Safari. Verifique a entrada na Vercel e no PRO, a persistência após fechar a aba e a confirmação do Chief ao reabrir. A emulação não verifica essas condições físicas.

## Regressão de rolagem

Com a interface local em `http://localhost:4217` conectada exclusivamente ao Convex do Preview verificado, execute `node ideas/mobile-dashboard/preview-smoke.cjs` na raiz. O teste usa Playwright com Chromium e WebKit. Cria duas sessões anônimas de teste, percorre **Changes** até o último item, verifica o marcador manual, a troca de tema e o isolamento do catálogo. No Chromium usa um gesto de toque. No WebKit emulado usa Page Down. A variável opcional `EVIDENCE` aponta para uma pasta existente onde salvar capturas.
