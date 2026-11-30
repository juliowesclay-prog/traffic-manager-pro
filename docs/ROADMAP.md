# Traffic Manager Pro — fases

## Fase 0 — cópia fiel (concluída em 27/11/2026)
Cópia do módulo Gestor de Tráfego do Prosed+ Saúde, sem alterar o original.

## Fase 1 — funcionar sozinho (concluída em 27/11/2026, aguardando aprovação)
- Login próprio da equipe (senha + autenticador), perfis Superadministrador, Gestor de tráfego, Marketing e Leitura.
- Banco próprio, com todos os dados separados por empresa (filtro automático + travas no banco).
- Cadastro de empresas, acesso por empresa, seletor da empresa aberta, suspender/reativar.
- Fonte de vendas por API com chave por empresa (cadastro, venda, estorno; sem duplicar; sem dados pessoais).
- Gestor de Tráfego (conexão Meta, painel, campanhas, vendas por anúncio, IA, ações com aprovação, conversões) ligado à fonte de vendas.
- Critério de conclusão: testes unitários, tipos, lint, build de produção e 35 testes de ponta a ponta passando.

## Próximas fases (propostas, dependem de aprovação)
- **Fase 2 — colocar no ar para uso interno**: hospedagem (VPS em São Paulo com Docker e Caddy), domínio, cofre de segredos, app real da Meta (análise do app pela Meta), agendador da rotina, backup do banco.
- **Fase 3 — ligar o Prosed+ Saúde como fonte de vendas**: o Prosed envia cadastros e vendas pela API (alteração no Prosed só com autorização).
- **Fase 4 — SaaS**: cadastro de clientes, planos e cobrança, painel por cliente, termos de uso.

## Módulo Marketing IA (por etapas; plano e custos aprovados à parte)
- **Etapa 1 — estrutura e biblioteca (27/11/2026, aprovada e na main)**: item Marketing no menu e as 7 seções;
  biblioteca de criativos (imagem, carrossel de 2 a 10 imagens, vídeo) com versões, status, aprovação, duplicar,
  excluir e pesquisa; envio de arquivos conferidos pelo conteúdo (PNG, JPG, WEBP, MP4, MOV), privados e por empresa;
  kit da marca (identidade, logomarca, redes, chamadas, informações oficiais com aprovação).
  Armazenamento local nesta etapa; na Vercel o envio fica bloqueado até ligar o Cloudflare R2.
- **Etapas 2 a 7 (27/11/2026, aguardando aprovação do merge)** — detalhes, configuração e custos em `docs/MARKETING-IA.md`:
  - Etapa 2: Estúdio IA (Claude, só com informações aprovadas da marca) e Criar Artes (PNG desenhado no servidor, 4 modelos, 3 formatos, foto por IA opcional).
  - Etapa 3: Criar Carrossel (2 a 10 páginas, capa e chamada final, ZIP).
  - Etapa 4: Editor de Vídeos (fila no Postgres + servidor FFmpeg fora da Vercel: cortes, silêncios, 4 formatos, legendas, logomarca, encerramento; transcrição Whisper).
  - Etapa 5: Canva (cada pessoa conecta a própria conta; importa PNG, carrossel ou MP4).
  - Etapa 6: Enviar para Meta (anúncio SEMPRE pausado, num conjunto existente, com alerta de política e histórico).
  - Etapa 7: Desempenho (por criativo e por tipo, com vendas reais e período citado).
  - Pendente de contratação/autorização: Cloudflare R2, chave da OpenAI, chave da Anthropic, servidor de vídeo, app do Canva e app real da Meta com ads_management.

## Créditos de IA incluídos no plano (30/11/2026, aguardando aprovação do merge)
- Decisão do CEO: a IA roda só na conta da plataforma, incluída na mensalidade. Sai a chave própria do cliente
  (a tabela ai_credentials ficou no banco, sem uso, até aprovação para apagar).
- Cota mensal por plano (Essencial 300, Profissional 1.000, Avançado 3.000), consumo por ação, bloqueio ao zerar,
  devolução automática quando a IA falha e pacotes extras que não vencem (lançados pelo superadmin).
- Tela Configuração › Créditos de IA; plano e pacotes no cadastro da empresa. Detalhes em docs/CREDITOS-IA.md.

## Criar campanhas na Meta pelo sistema (plano aprovado em 28/11/2026)
Plano: campanha, público, orçamento e anúncios feitos no Traffic Manager Pro, sem abrir a Meta. Ficam na Meta
só tarefas de uma vez por empresa (pagamento, verificação da empresa, ligar página/Instagram, domínio).
- **Etapa 1 — Nova campanha, sempre pausada (28/11/2026, aguardando aprovação)**: tela Resultados › Nova campanha
  (só Gestor e Superadmin) com objetivo (tráfego, cadastros e vendas no site com pixel, reconhecimento), público
  (estados e cidades pela busca da Meta, idade, gênero, interesses, Advantage+), estimativa do tamanho do público,
  orçamento diário (R$ 6 a R$ 10 mil) com gasto máximo calculado, início e término, e anúncio com criativo aprovado da
  biblioteca. Cria campanha + conjunto + anúncio PAUSADOS; se algo falhar no meio, apaga a campanha pausada criada
  pela metade. Checklist "Primeiros passos na Meta". Histórico por empresa (meta_campaign_builds) e auditoria.
- Etapa 2 — publicar com aprovação (gasto máximo na tela, teto mensal por empresa e teto na conta da Meta).
- Etapa 3 — públicos personalizados (clientes com hash, visitantes do site, semelhantes).
- Etapa 4 — formulário de cadastro (anúncio de leads) com os cadastros entrando no sistema.
