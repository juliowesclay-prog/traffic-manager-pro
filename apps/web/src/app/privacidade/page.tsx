import type { Metadata } from "next";
import { Container } from "@tmp/ui";

export const metadata: Metadata = { title: "Política de Privacidade" };

/** Contato do responsável pelos dados (LGPD). Configurável sem mudar o código. */
const contact = process.env.PRIVACY_CONTACT_EMAIL?.trim() || null;

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-8 grid gap-3">
      <h2 className="font-display text-xl font-bold text-ink">{title}</h2>
      {children}
    </section>
  );
}

/**
 * Página pública exigida pela Meta para o app ficar em modo público (Live):
 * política de privacidade e instruções de exclusão de dados (#exclusao).
 */
export default function PrivacyPage() {
  const reach = contact ? (
    <>
      pelo e-mail{" "}
      <a href={`mailto:${contact}`} className="font-semibold underline">
        {contact}
      </a>
    </>
  ) : (
    "pelo canal de atendimento da empresa que liberou o seu acesso"
  );
  return (
    <main id="conteudo">
      <Container className="max-w-3xl py-12 text-ink">
        <h1 className="font-display text-3xl font-extrabold text-navy">Política de Privacidade</h1>
        <p className="mt-2 text-ink-soft">Traffic Manager Pro · atualizada em 28/11/2026</p>

        <Section title="O que é o Traffic Manager Pro">
          <p>
            Sistema de uso interno para empresas gerenciarem suas próprias campanhas de anúncios na Meta
            (Facebook e Instagram) e seus materiais de marketing. Não é uma rede social e não vende dados.
          </p>
        </Section>

        <Section title="Quais dados usamos">
          <ul className="list-disc space-y-1 pl-6">
            <li>Dados de acesso dos usuários da empresa (nome, e-mail e registros de acesso).</li>
            <li>
              Dados da conta de anúncios da empresa na Meta, autorizados por quem conectou a conta: campanhas,
              conjuntos, anúncios, páginas e métricas de desempenho.
            </li>
            <li>Criativos (imagens, vídeos e textos) enviados pela própria empresa.</li>
          </ul>
          <p>
            Não coletamos dados pessoais das pessoas que veem os anúncios. As métricas da Meta chegam
            agregadas.
          </p>
        </Section>

        <Section title="Para que usamos">
          <p>
            Somente para criar, acompanhar e organizar as campanhas da própria empresa, a pedido dela
            (execução de contrato e legítimo interesse, conforme a LGPD, Lei 13.709/2018).
          </p>
        </Section>

        <Section title="Como protegemos">
          <p>
            Os dados de cada empresa ficam separados. As chaves de acesso à Meta são guardadas criptografadas.
            As ações importantes ficam registradas em trilha de auditoria. Não compartilhamos dados com
            terceiros, exceto os provedores que hospedam o sistema e a própria Meta, quando a empresa pede
            para enviar um anúncio.
          </p>
        </Section>

        <Section title="Por quanto tempo guardamos">
          <p>
            Enquanto a empresa usar o sistema. Ao fim do uso, ou a pedido, os dados são apagados, exceto o que
            a lei obrigar a manter.
          </p>
        </Section>

        <Section id="exclusao" title="Como pedir a exclusão dos seus dados">
          <ol className="list-decimal space-y-1 pl-6">
            <li>
              Para desligar o acesso à Meta na hora: no Facebook, abra Configurações e privacidade ›
              Configurações › Integrações comerciais, e remova o Traffic Manager Pro.
            </li>
            <li>
              Para apagar os dados guardados no sistema: peça {reach}, informando o e-mail usado no acesso.
              Respondemos em até 15 dias, como prevê a LGPD.
            </li>
          </ol>
        </Section>

        <Section title="Seus direitos">
          <p>Você pode pedir acesso, correção, exclusão e informações sobre o uso dos seus dados {reach}.</p>
        </Section>
      </Container>
    </main>
  );
}
