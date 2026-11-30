# Créditos de IA

Toda a IA do Traffic Manager Pro (IA analista, Estúdio IA, fotos por IA, legendas e edição de vídeo) roda na
conta de desenvolvedor da plataforma e vem incluída na mensalidade. Cada empresa tem uma cota mensal de créditos.

## Regras
- **Cota do plano:** renova no dia 1º (fuso da empresa) e não acumula.
- **Pacotes extras:** lançados pelo superadministrador em Empresas › (empresa) › Créditos de IA. Não vencem e só
  são usados depois que a cota do mês acaba. A venda/cobrança do pacote é feita fora do sistema por enquanto.
- **Reserva antes da IA:** cada ação reserva os créditos antes de chamar a IA, com trava por empresa (dois pedidos
  ao mesmo tempo não passam do limite). Sem saldo, a ação é bloqueada com aviso; o resto do sistema segue normal.
- **Devolução automática:** se a IA falhar, a tarefa de vídeo falhar/for cancelada ou uma análise ficar presa, os
  créditos voltam.
- **Edição de vídeo:** cobra 2 créditos por formato pedido; se só parte dos formatos sair, não há devolução parcial
  (só devolve se nenhum formato sair).
- Créditos por ação e planos ficam em `packages/core/src/ai-credits.ts`. Ação nova exige migration que troque o
  CHECK de `ai_usage.feature`.

## Referência de custo (estudo do MERCURY, 30/11/2026)
1 crédito ≈ US$ 0,01 de custo de IA. Estudo completo de planos, preços e margens em
`/mnt/project-files/creditos-ia/planos-e-custos.md` (pasta do projeto).
