# Painel local para iPhone

Protótipo isolado com exemplos fictícios. Rode com Node 22 na pasta `ideas/mobile-dashboard`. O painel não usa dependências do PRO, credenciais, banco ou APIs. Use apenas texto de teste.

## Abrir

- No Mac, rode `node server.mjs` e abra [o painel local](http://127.0.0.1:4186/).
- No iPhone, conecte os dois aparelhos à mesma rede privada de confiança. Rode `node server.mjs --iphone` no Mac e abra no Safari o endereço impresso no terminal. Mantenha o Mac acordado. Se necessário, permita o acesso pela rede local.
- Para encerrar, use Ctrl+C no terminal do servidor. O servidor só entrega os cinco arquivos do protótipo. A opção de iPhone usa HTTP no primeiro IPv4 privado encontrado e gera um caminho aleatório a cada partida. Qualquer pessoa com o endereço e acesso à rede pode abrir os exemplos em seu próprio navegador.

## Roteiro de validação

1. Abra **Mudanças**, recarregue e confira que nada sumiu. Toque em **Vi até aqui**. O marcador cobre até a mudança mais recente. As duas pendências continuam em **Para decidir**. O histórico fica em **Ver mudanças anteriores**.
2. Edite o título e o prompt da conversa diretamente no cartão. Dê **OK**. Altere uma palavra e veja o pedido voltar a pendente. Confira o OK anterior em **Histórico** e aprove a nova versão.
3. No e-mail, abra o artigo fictício. Toque em **Comentar** e digite um ajuste. O texto substitui a proposta e o OK desaparece. O comentário é salvo a cada edição e pode ser apagado antes do recebimento. Feche e reabra o navegador no mesmo endereço.
4. Entre em **Chief of Staff**. Na conversa, use **Receber → Executar → Simular falha**. Confira a falha no painel, volte à fila e escolha **Tentar de novo → Concluir**.
5. No e-mail, use **Receber → Revisar**. Escreva uma proposta diferente e toque em **Devolver nova versão**. Volte ao painel e confira a nova pendência, o comentário anterior no histórico e a execução da conversa. Aprove o e-mail e simule o recebimento e a execução.
6. No **Catálogo**, escolha um componente, uma propriedade e altere o valor. Use **Comparar** para ver duas variantes com os mesmos dados. A versão atual usa a mesma função de renderização do painel. As versões anteriores são exemplos visuais simulados. A edição do catálogo é independente e dura até recarregar.

## Limites

O Chief of Staff é operado manualmente no mesmo navegador. Nenhuma mensagem é enviada, nenhuma conversa é aberta e nenhum modelo é chamado. Um OK concluído fica no histórico mesmo após edições. Uma edição interrompe a execução pendente da versão anterior.

O painel salva decisões, conteúdo, etapas e marcador no localStorage do navegador por origem. O rascunho do operador só se torna versão ao ser devolvido. Mac e iPhone não se sincronizam. Use uma aba por vez. Navegação privada, troca de navegador, mudança de IP ou limpeza de dados podem tornar o histórico indisponível. O servidor não recebe as decisões.

## Testes

- `node --test model.test.mjs` testa marcador, versões, transições, falha e repetição.
- Com o servidor rodando, `node smoke.cjs` usa Playwright e Chromium em um perfil temporário. Para evitar instalar dependências no projeto, aponte `PLAYWRIGHT` para uma instalação existente do pacote e `CHROMIUM` para o executável, se necessário. `DASHBOARD_URL` permite testar o endereço privado impresso pelo servidor. `EVIDENCE` aponta para uma pasta existente onde salvar as capturas.
- O teste de navegador emula dimensões e toque de iPhone. A validação de teclado, áreas seguras e persistência no Safari físico requer o aparelho.
