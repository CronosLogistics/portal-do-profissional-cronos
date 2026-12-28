# Atualização visual do Portal do Profissional
## Kanban de tickets (SharePoint)
- [x] Quadro por status, cartão com Descrição bloqueada e campos editáveis, gravação só do que mudou e acesso restrito a Administrativo, Tecnologia/TI e administradores.
- [ ] Primeira gravação real em um ticket (mover ou salvar solução) para confirmar a permissão de escrita da conexão e o disparo das automações. Aguarda a usuária escolher um ticket de teste.
## Treinamentos no portal (conexão com o SharePoint)
- [x] Liberar o menu Gestão de Pessoas para administradores e GP, mantendo demais profissionais fora da liberação temporária; 256 testes aprovados e painel/menu conferidos com administradora. Sessão pessoal de GP não exercitada; ações internas mantêm suas permissões específicas.
- [x] Restringir temporariamente o novo módulo a administradores e Gestão de Pessoas no menu, nas páginas e nas consultas/gravações; automações continuam pendentes para adaptação posterior.
- [x] Ler catálogo, agendamentos, presenças, avaliações, pontuação e profissionais das listas reais; turmas e avisos no banco do portal. 250 testes aprovados; telas de colaborador e de responsável conferidas com sessão real, painel da Gestão de Pessoas e relatórios conferidos só pelas regras com os dados reais.
- [x] Gravar respostas de presença, marcação do responsável, envio e finalização pela GP, avaliação, confirmação de vídeo aula, cadastro e agendamento, enviando só os campos alterados. Formato dos campos coberto por testes; nenhuma gravação real foi feita nas listas para não disparar os fluxos.
- [ ] Primeiro teste real de gravação com um treinamento de teste combinado com a Gestão de Pessoas (dispara reunião e e-mails dos fluxos). Aguarda a usuária.
- [ ] Adaptar os fluxos do Power Automate (seção 9.1): alerta de 1 h, fim do prazo, e-mail dos avisos, RQ-02-16 e chamada do fluxo Atualizar. Depende do time do Power Automate e do endereço do fluxo.

## Férias dos liderados
- [x] Mostrar em aquisição o acumulado de 2,5 dias por mês (até 30) e listar à parte as férias já programadas, sem descontar duas vezes; 24 testes aprovados com os valores da relação da folha e cálculo conferido com os dados reais do SharePoint. Tabela não vista na tela com conta de gestor administrador.
- [x] Criar aba para coordenador/supervisor (sem coordenador, o supervisor; Líder Direto fora) com os dias disponíveis e em aquisição de cada liderado pelo Controle de Saldos; 30 testes aprovados, saldos reais conferidos no servidor para gestores e não gestores e aba oculta conferida na tela de quem não lidera. Tabela não vista na tela com conta de gestor.
## Comunicação de ausência
- [x] Liberar a aba e a consulta de destinatários para todos os profissionais ativos, preservando autenticação e envio pelo Outlook sem registro; 12 testes aprovados, incluindo acesso sem permissão administrativa e bloqueio de inativos, e formulário autenticado preenchido e conferido.
- [x] Acrescentar início e retorno para ausências de vários dias, validar a ordem das datas e incluir ambas no e-mail; nove testes aprovados e formulário autenticado conferido no computador/celular com abertura do e-mail, preservando acesso administrativo e ausência de registro.
- [x] Resolver o destinatário de liderança pelo mesmo gestor do perfil, incluindo o e-mail do cadastro por ID e mantendo apenas GP/Rayane quando não há vínculo; erros de consulta não são tratados como ausência de gestor.
- [x] Adicionar meio período/dia inteiro e preparar mensagem no formato solicitado, mantendo observação opcional e destinatários fixos mais liderança verificada.
- [x] Incluir quadro ao lado das férias, data e observação opcional sem gravar dados no portal.
- [x] Substituir envio automático por abertura de e-mail preenchido, igual às férias, para Rayane, Gestão de Pessoas e gestor do perfil, sem gravar o comunicado.
## Felizômetro
- [x] Liberar relatório também para administradores de sistema ativos, preservando as três profissionais e bloqueando os demais; regra conferida no banco, 11 testes aprovados e relatório aberto com sessão real de administradora.
- [x] Restringir relatório às contas ativas de Marcelli Montagnini, Bruna Hlatki e Gabrielle Rossato, sem exceção administrativa; regra aplicada no banco e 11 testes aprovados. Sessão autenticada de outra pessoa redirecionada ao início, sem link no menu; acesso positivo das três contas validado em teste isolado, não nas sessões pessoais.
- [x] Padronizar fontes, ampliar o filtro de mês e alinhar cabeçalhos/colunas do Termômetro; 10 testes aprovados e tela autenticada/filtros conferidos em 1169px e 390px, calendário inteiro e sem transbordamento ou erros. Sem respostas consolidadas reais nesta sessão.
- [x] Remover Radar de Atenção e meta ilustrativa, enquadrar gráficos no padrão do portal e mostrar estados vazios claros, preservando relatos e consolidação diária; 10 testes aprovados e painel autenticado/filtro/relatos conferidos no computador e abertura no celular sem transbordamento. Sem resultados consolidados reais para validar gráficos preenchidos nesta sessão.
- [x] Remover quórum mínimo e preservar fechamento diário com última/próxima consolidação às 00:00 de Brasília; 20 testes aprovados, funções confirmadas no banco e painel autenticado conferido após recarga no computador/celular, sem erros ou transbordamento. Nenhum voto fictício gravado no portal.
- [x] Manter relatórios na seção Gestão e preservar permissões de Gestão de Pessoas, Qualidade e administradores.
- [x] Usar quatro sentimentos preservando respostas anteriores e anonimato.
- [x] Montar painel consolidado conforme referência; 34 testes passam. Sessão real, filtros e menu Gestão conferidos no computador/celular sem erros ou transbordamento. Quatro emojis e painel populado conferidos com projeções temporárias só no navegador; votos não foram gravados na pesquisa real. Participação identificada como estimativa e temas agrupados por palavras-chave.
- [x] Registrar pulso de segunda/sexta com participação separada e relatório anônimo protegido; todas as respostas de dias encerrados, sem quórum mínimo.
- [x] Adicionar balão na página inicial, relato opcional e destaque de anonimato.
- [x] Agrupar relatórios preservando acesso existente; 17 testes aprovados, balão/seleção/relato/pular/reabrir e relatórios conferidos com sessão real no computador/celular sem erros ou transbordamento. Envio/persistência e projeções populadas validados em banco isolado; não foram gravadas respostas fictícias no portal real.
## Acessos e Sistemas
- [x] Adicionar seção Treinamentos e Desenvolvimento com os três formulários oficiais, sem alterar a liberação do módulo interno; 15 testes aprovados, cartões e destinos em nova aba conferidos na tela autenticada no computador/celular e após recarga. Envio dos formulários externos não exercitado.
- [x] Adicionar Reembolso e Cronos Insights, renomear o atalho anterior para Visualização QBr; 12 testes aprovados e oito destinos conferidos na tela autenticada, preservados após recarga sem transbordamento ou erros. Logins externos não exercitados.
- [x] Adicionar submenu em Documentos Cronos e guia com os seis links, visível a todos os profissionais, com identificação do Logcomex para Comercial e login Sólides sem sessão compartilhada.
- [x] Validar 11 testes, sessão real, submenu e recarga, seis links em novas abas e telas de 991px, 1364px e 390px sem transbordamento; logins dos sistemas externos não exercitados.
## Identificação e atualização do organograma
- [x] Renomear o resumo para Organograma Cronos Brasil e exibir, ao final, a data e hora registrada da sincronização ou edição mais recente, no horário de Brasília.
- [x] Validar 28 testes e leitura na tela autenticada: data no rodapé, mantida ao recarregar, sem erros na página.
## Pricing Internacional
- [x] Incluir Pricing Internacional no grupo de Pricing Aéreo, abaixo da coordenação da Paloma, mantendo o departamento original e a estrutura fixa separada da sincronização.
- [x] Validar 25 testes e tela autenticada no computador/celular: Paloma acima das três áreas, Thaina em Pricing Internacional, setores preservados na edição e agrupamento mantido na recarga, sem erros ou transbordamento.
## Coordenação de Administrativo e Gestão de Pessoas
- [x] Remover o grupo conjunto e repetir o cartão da Gabrielle como coordenadora nos dois setores, preservando cadastros, contagem de pessoas e reporte à Diretoria.
- [x] Validar 23 testes e tela autenticada: 153 cadastros únicos, Gabrielle acima das duas equipes, três setas rosas preservadas, edição compartilhada/cancelamento/recarga e celular sem transbordamento ou erros.
## Setores compartilhados pela Diretoria
- [x] Ligar Gestão de Pessoas, Qualidade e Tecnologia diretamente à Diretoria com setas rosas distintas, preservando os outros vínculos e os 153 profissionais.
- [x] Validar 18 testes e tela autenticada no computador/celular; setas medidas no setor correto após zoom, busca, edição, arraste e recarga, sem erros ou transbordamento horizontal.
## Padronização dos gestores no organograma
- [x] Mostrar Gestão nos cabeçalhos dos quatro grupos e manter os cartões das gestoras em suas áreas, abaixo dos cabeçalhos.
- [x] Validar 14 testes, os quatro grupos na tela autenticada, seleção, edição e recarga; computador e celular sem erros ou transbordamento.
## Atualização automática do organograma
- [x] Incluir admitidos ativos na sincronização Microsoft existente, sem criar contas para convidados ou usuários técnicos e sem duplicar perfis; lote idempotente limitado a 50.
- [x] Preservar exclusão de desligados, setores, liderança e ajustes manuais; atualização forçada não informa sucesso se a trava de setores impedir a aplicação.
- [x] Validar 69 testes e duas sincronizações autenticadas: 14 profissionais incluídos, segunda execução sem duplicações, setores/liderança conferidos, organograma de 139 para 153 profissionais e sem erros.
## Ranking de treinamentos
- [x] Excluir coordenadores e supervisores antes da seleção dos três lugares; 20 testes aprovados e pódio autenticado conferido: Julia Solano, Ingryd Padilha e Beatriz Sabino.
## Uso local no Cursor
- [x] Evitar gravações administrativas de acesso e sincronização de setores no desenvolvimento sem credencial privilegiada, mantendo autenticação e consulta protegida.
- [x] Validar caminhos locais sem credencial e preservação da sincronização com credencial: 25 testes aprovados e compilação automática OK; verificação visual indisponível por timeout do preview.
## Avisos importantes
- [x] Adicionar importância protegida por permissão, confirmação automática e preservação após publicação.
- [x] Ajustar opções do formulário, filtro com contador e identificação na lista, leitor e sino.
- [x] Validar 45 testes e fluxo autenticado de publicação direcionada, leitura coletiva sem ciência, sino persistente, confirmação e arquivamento; opções conferidas no computador/celular, sem erros. Agendamento e permissões negativas verificados por testes; avisos temporários arquivados.
## Prazo de resposta das pesquisas
- [x] Adicionar prazo opcional na criação, rascunhos e edição, com vencimento ao final do dia em Brasília.
- [x] Bloquear respostas vencidas e removê-las das pendências sem apagar respostas anteriores.
- [x] Validar testes de vencimento, preservação e reabertura; criação, edição e remoção de prazo relidas na tela autenticada, computador/celular sem erros. Pesquisas temporárias removidas.
## Feedbacks sem equipe vinculada
- [x] Mostrar diretamente recebidos sem abas para profissionais sem liderados; preservar abas para quem possui equipe, mesmo sem feedbacks.
- [x] Validar 14 testes e tela autenticada de Maria sem abas; conta sem feedbacks recebidos, portanto nenhum cartão real foi exercitado nesta verificação.
## Feedbacks por hierarquia
- [x] Separar Feedbacks dos liderados e Feedbacks recebidos, com escopo por nível de liderança do SharePoint e sem alterar pendências.
- [x] Validar 27 testes e as duas abas autenticadas sem erros; a conta disponível não tem feedbacks próprios ou de liderados, portanto cartões reais de equipe não foram exercitados.
## Correção de liderança de supervisores
- [x] Reconhecer SupervisorLookupId simples e múltiplo, preservando a hierarquia e permissões; 48 testes passaram.
- [x] Atualizar vínculos reais e verificar na conta de Natan: 2 pendências pessoais e 16 dos liderados (7 de Mateus e 9 de Vitor), com contador pessoal separado e sem erros na tela.
## Banners e apresentação do Insider
- [x] Permitir substituir todos os banners por edição, mantendo as imagens anteriores como padrão.
- [x] Restaurar a edição de Maria Gerotti de 29/10/2026 ao carrossel para apresentação, preservando data original e edição teste arquivada.
- [x] Validar 34 testes e fluxo autenticado: abertura pelo carrossel, envio/salvamento/releitura de banner e janela no celular; imagem padrão restaurada após teste, sem erros.
## Apresentação dos feedbacks
- [x] Usar cartões abertos em Feedback do gestor, seguindo Elogios, sem status ou link para o item.
- [x] Remover etiqueta de status dos Elogios.
- [x] Validar 13 testes e Elogios com registro real em computador/celular; Feedback do gestor carregou sem erros, mas a conta disponível não tem mensagens recebidas para conferir um cartão real.
## Nomes dos menus e tarefas de feedback
- [x] Renomear questionários para Pesquisas e links para Lista de Formulários Internos.
- [x] Remover Para responder de Feedback do gestor; tarefas do autor permanecem na categoria de feedback já existente em Pendências e na contagem, sem duplicação.
- [x] Validar 17 testes e navegação autenticada nos quatro menus, incluindo celular sem transbordamento ou erros; conta testada sem tarefas de feedback, portanto abertura de tarefa real não exercitada.
## Notificações e edição de informações
- [x] Notificar posts vigentes de aniversário e tempo de casa em Avisos e no sino, com leitura individual e abertura no mural.
- [x] Adicionar formatação em Programas de Recompensas e janela interna para links com texto de exibição, compartilhada com Novo aviso.
- [x] Incluir links de Site e Materiais / passo a passo em Programas de Recompensas.
- [x] Validar 40 testes e fluxos autenticados de publicação, sino, abertura, salvamento de texto e links; janela conferida no celular, sem erros. Registros temporários removidos.
## Destinatários dos avisos
- [x] Selecionar todos os profissionais ou um ou mais departamentos sincronizados no campo Para, com busca e prévia.
- [x] Aplicar destinatários na central, sino, leituras e acompanhamento; 30 testes passam. Envio, edição, entrega a Tecnologia e bloqueio fora do departamento verificados na tela, sem erros; avisos temporários arquivados.
## Avisos com confirmação de leitura
- [x] Adicionar permissão departamental, confirmação explícita e proteção contra leitura automática/coletiva; 69 perfis sincronizados conforme as tags existentes.
- [x] Substituir opção Insider, adicionar filtro obrigatório, sino persistente e acompanhamento nominal.
- [x] Validar 45 testes e fluxo autenticado de criação, leitura sem confirmação, leitura coletiva, sino, confirmação e relatório; aviso temporário arquivado após teste.
## Administração exclusiva
- [x] Auditar todos os perfis e bloquear permissões administrativas fora de Administrador de sistema, incluindo futuras sincronizações; removidas dos quatro perfis departamentais encontrados.
- [x] Validar Qualidade e Administrador na tela, sem erros; 24 testes passam, incluindo proteção da sincronização e preservação das permissões operacionais.
## Formulários internos
- [x] Adicionar exclusão confirmada por gestores e remover registros correspondentes do portal e SharePoint; 14 testes passam, criação/resposta/cancelamento/exclusão verificados na tela e remoção confirmada no SharePoint.
- [x] Permitir edição após envio preservando perguntas e respostas existentes e mantendo anonimato.
- [x] Registrar cada resposta completa em uma única linha no SharePoint; formulários existentes salvos e registros antigos consolidados, com leitura real confirmada.
- [x] Criar menu separado, questionários com perguntas sequenciais e gestão por formularios.gerenciar.
- [x] Manter questionários pendentes até resposta; anonimato oculta identidades de respostas e pendentes dos gestores.
- [x] Registrar perguntas e respostas na lista Registro Padrão para Formulários via conexão Microsoft SharePoint; 27 testes passam, criação/resposta/resultados anônimos verificados na tela e quatro registros confirmados no SharePoint. Registros de teste removidos.
## Setores e liderança
- [x] Usar Departamento Atual de Profissionais Brasil, com contratação como alternativa quando vazio; 16 testes passam e sincronização real concluída sem erro. Conta Cloud acessou pendências, mas não possui setor no SharePoint; ingresso de um novo contratado real não exercitado.
- [x] Confirmar substituição dos perfis atuais, preservando Administrador de sistema, e consulta própria/liderados por nível autorizado.
- [x] Vincular setor automaticamente e sincronizar perfis por departamento e nível de liderança.
- [x] Expandir consulta de pendências para liderados conforme hierarquia e permissões.
- [x] Validar 45 testes, sincronização real dos 30 departamentos e hierarquia de Caxias; setor e perfis conferidos no portal em 873px. Consulta de linhas como Matheus/Ana/Alexey não exercitada: essas contas ainda não constam no portal.
## Consulta de férias
- [x] Mapear campos de programação, retorno com extras e status dos ativos (colunas/filtros exatos da exibição ATIVOS não disponíveis por Graph v1.0; usados campos de consulta informados ao usuário).
- [x] Criar submenu em Avisos e tabela com retorno ajustado por dias extras.
- [x] Validar 9 testes e consulta autenticada com 327 registros reais, busca e tela de 873px sem erros.
## Feedback do gestor via SharePoint
- [x] Exibir pendências para responder por Autor, separadas dos feedbacks recebidos; 15 testes passam e ambas as abas carregam sem erros (conta atual sem registros; resposta real no SharePoint não verificada).
- [x] Mapear destinatário e conteúdo da lista Feedbacks Gestores.
- [x] Integrar mensagens recebidas por profissional; 13 testes passam e leitura autenticada sem erros (conta atual sem feedbacks recebidos; abertura de mensagem real não verificada pela tela).

- [x] Aplicar a paleta branca/vinho e o menu lateral recolhível.
- [x] Substituir a página inicial por saudação e atalhos para as ações existentes.
- [x] Criar login dividido com imagem e acesso Microsoft.
- [x] Harmonizar as páginas e verificar navegação autenticada e apresentação.

## Comentários e reações
- [x] Aplicar migrações compatíveis para interações do compilado e reações do mural.
- [x] Validar permissões, troca de reação e leitura no portal.
## Feedback (D1)
- [x] Menu Feedback com elogios próprios e da equipe (SharePoint RQ0013).

## Tour (F1)
- [x] Tour de boas-vindas na primeira entrada.

## Montagem mensal do Cronos Insider
- [x] Adicionar atualização de pessoas pelo SharePoint exclusiva de administradores, preservando conteúdo e fotos das pessoas mantidas; 45 testes aprovados, compilação OK e botão/confirmação/cancelamento verificados na sessão administrativa. Nenhuma edição real foi atualizada durante a verificação.
- [x] Validar modelo, campos do SharePoint e decisões de calendário e saída.
- [x] Apresentar plano para editor do RH e preparação mensal automática.
- [x] Implementar editor do RH, fotos, prévia e publicação integrada aos avisos.
- [x] Agendar preparação no primeiro dia de segunda a sexta e validar regras e fluxo real.

## Ajustes de comemorações e Insider
- [x] Reset automático das comemorações no primeiro dia útil do mês seguinte.
- [x] Exibir quem deu o elogio no Feedback.
- [x] Comentários e reações no Insider como no compilado.
- [x] Identificar escritório pela lista de profissionais.
- [x] Corrigir tela branca ao retornar da seleção de foto.

## Ajustes de datas e Elogios
- [x] Usar campo de data nos eventos do Insider.
- [x] Renomear o menu e a página Feedback para Elogios.
- [x] Buscar o autor na coluna Criado por do SharePoint e validar.

## Edição de formulários
- [x] Migrar os links atuais para cadastro editável e proteger acesso por perfil.
- [x] Permitir adicionar e editar formulários e validar salvamento e permissões.

## Pendências de informação documentada
- [x] Mapear a lista Revisão de Documentos e integrar as pendências do responsável.
- [x] Adicionar a seção sanfonada e validar regras e leitura autenticada (conta atual sem revisões pendentes).

## Pendências de Gestão de Pessoas
- [x] Mapear as seis listas e campos de responsáveis no SharePoint.
- [x] Implementar filtros protegidos e a aba com menus sanfonados.
- [x] Testar regras de visualização e verificar a leitura no portal (conta atual sem pendências atribuídas; leitura de linhas por GP não verificada pela tela).

## Liberação das pendências prioritárias
- [x] Liberar menu e consultas para todos os profissionais ativos, preservando os filtros por responsável e perfil.
- [x] Validar testes de acesso para funcionário, RH e administrador e leitura autenticada das duas abas (sessão disponível de administrador; filtros individuais preservados).

## Migrações de ponto 82 e 83
- [x] Aplicar as duas migrações sem alterar os arquivos originais; estruturas e bloqueio de acesso direto confirmados no Lovable Cloud, sem cargas ou mapeamentos importados.
- [x] Validar compilação automática e 82 testes de importação, acesso, conferência, aplicação e reversão; um teste depende de planilha local ausente e foi ignorado. Não foi feita importação real nem teste da interface.

## Migrações 85 e 86
- [x] Corrigir o encadeamento dos registros auxiliares sem modificar o SQL original; compilação aprovada e 42 testes de carga/aplicação/reversão aprovados.
- [x] Aplicar a 86 e a remoção corrigida dos anexos prevista na 85, por migração auxiliar 87; tabela/funções/políticas de anexos removidas e retorno/permissões de apply/revert confirmados no banco. 61 testes aprovados e compilação automática OK; nenhuma carga real aplicada e interface não exercitada.
- [ ] Remover o bucket privado vazio dos antigos PDFs. A exclusão foi bloqueada pela proteção do Storage; aguarda ferramenta de exclusão via Storage API ou remoção no painel de Storage. Nenhum arquivo armazenado; políticas de acesso removidas.

## Migração de ponto 90
- [x] Aplicar a única migração pendente, 90, sem modificar seu SQL; registro auxiliar 91 acionou a execução. Funções e execução restrita ao serviço confirmadas no banco, 13 testes de aplicação/reversão aprovados e compilação automática OK. Nenhuma carga real importada ou revertida; interface não exercitada.

## Migração de Ponto 92
- [x] Aplicar a 92 sem alterar seu conteúdo, acionada pelo registro auxiliar 93; histórico confirmado, 20 testes de permissões e bloqueios aprovados e compilação automática OK. Nenhuma carga de ponto importada e menu não exercitado em sessão autenticada nesta verificação.

## Migração de pesquisas 94
- [x] Aplicar a 94 sem alterar seu SQL original, acionada pelo registro auxiliar 95; colunas de destinatários confirmadas no Lovable Cloud, seis testes de entrega por departamento e bloqueios aprovados, tipagem regenerada e compilação automática OK. Nenhuma pesquisa real criada ou respondida; interface não exercitada nesta verificação.

## Liberação temporária do Ponto
- [x] Restringir menu, página e todas as consultas de Ponto a administradores, preservando regras de identidade e hierarquia; 18 testes aprovados e compilação OK. Página e recarga conferidas na sessão de administradora; bloqueios de não-admins exercitados por testes, não em sessão pessoal.

## Migrações de pesquisas 96 e 97
- [x] Aplicar a 96 e a 97 sem alterar o SQL original, acionadas pelo registro auxiliar 98; colunas de pessoas destinatárias e busca unificada confirmadas no Lovable Cloud, execução negada a visitantes sem login, 1052 testes aprovados e compilação automática OK. Nenhuma pesquisa real criada ou respondida; interface não exercitada nesta verificação.

## Migração de avisos 99
- [x] Aplicar a 99 sem alterar o SQL original, acionada pelo registro auxiliar 100; coluna de pessoas destinatárias e busca unificada confirmadas no Lovable Cloud, execução negada a visitantes. Nenhum aviso real criado ou alterado; tela de novo aviso não exercitada.

## Migração de aprovação de férias 101
- [x] Aplicar a 101 sem alterar o SQL original, acionada pelo registro auxiliar 102; tabela com RLS, leitura por colaborador/gestor/GP/admins e funções protegidas confirmadas no Lovable Cloud. 66 testes de férias aprovados e compilação automática OK; nenhum pedido real criado, aprovado ou recusado e fluxo na tela não exercitado.
