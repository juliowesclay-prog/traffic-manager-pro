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

## Preços aprovados pelo CEO (30/11/2026)
| Plano | Créditos/mês | Mensalidade |
|---|---|---|
| Essencial | 300 | R$ 197 |
| Profissional | 1.000 | R$ 397 |
| Avançado | 3.000 | R$ 997 |

Pacotes extras: 100 créditos R$ 29 · 500 R$ 129 · 1.000 R$ 239 · 3.000 R$ 649.

## Provedores
- Textos e análises: Claude (Anthropic), chave da plataforma em `ANTHROPIC_API_KEY` (só no cofre da Vercel).
- Fotos por IA e legendas automáticas: OpenAI (decisão de 30/11/2026), chave em `OPENAI_API_KEY`. Imagem:
  gpt-image-2.5-sunburst (o gpt-image-1 foi desligado em 23/10/2026). Legendas: whisper-1 (a OpenAI desliga em
  26/02/2027; trocar antes). Sem a chave, essas ações aparecem como "em breve".

## Referência de custo (estudo do MERCURY, 30/11/2026)
1 crédito ≈ US$ 0,01 de custo de IA. Estudo completo de planos, preços e margens em
`/mnt/project-files/creditos-ia/planos-e-custos.md` (pasta do projeto).
