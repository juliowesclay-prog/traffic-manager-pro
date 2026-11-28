import Link from "next/link";
import type { ReactNode } from "react";
import { CircleCheck, CircleHelp, CircleX, ExternalLink } from "lucide-react";
import { Card } from "@tmp/ui";

/** Situação de cada etapa (vinda de metaReadiness). null = o sistema não consegue conferir sozinho. */
export interface MetaSetupStatus {
  connected: boolean;
  manage: boolean;
  pagePermission: boolean;
  account: { id: string; name: string; active: boolean } | null;
  page: boolean | null;
  instagram: boolean | null;
  pixel: boolean;
}

const ext = "inline-flex items-center gap-1 font-semibold text-accent-text underline";

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={ext}>
      {children}
      <ExternalLink aria-hidden="true" className="size-3.5" />
      <span className="sr-only">(abre em nova aba)</span>
    </a>
  );
}

function In({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={ext}>
      {children}
    </Link>
  );
}

function Step({
  n,
  ok,
  title,
  why,
  optional,
  children,
}: {
  n: number;
  ok: boolean | null;
  title: string;
  why: string;
  optional?: boolean;
  children: ReactNode;
}) {
  const Icon = ok === true ? CircleCheck : ok === false ? CircleX : CircleHelp;
  const tone = ok === true ? "text-saving-dark" : ok === false ? "text-red-dark" : "text-ink-soft";
  const state = ok === true ? "Feito" : ok === false ? (optional ? "Opcional" : "Falta fazer") : "Confira";
  return (
    <li>
      <details open={ok !== true} className="group rounded-xl border border-line p-3 open:bg-navy-50/40">
        <summary className="flex cursor-pointer list-none items-start gap-3">
          <Icon aria-hidden="true" className={`mt-0.5 size-5 shrink-0 ${tone}`} />
          <span className="min-w-0 flex-1">
            <span className="font-semibold">
              {n}. {title}
              {optional ? " (opcional)" : ""}
            </span>
            <span className="block text-sm text-ink-soft">{why}</span>
          </span>
          <span className={`shrink-0 text-sm font-semibold ${tone}`}>{state}</span>
        </summary>
        <ol className="mt-3 ml-8 grid list-decimal gap-1.5 pl-4 text-sm">{children}</ol>
      </details>
    </li>
  );
}

/**
 * "Primeiros passos na Meta": o que a empresa faz uma vez para criar campanhas pelo sistema,
 * com passo a passo e link direto para a tela certa da Meta.
 */
export function MetaSetupGuide({ s, appUrl }: { s: MetaSetupStatus; appUrl: string }) {
  const act = s.account?.id.replace(/^act_/, "") ?? "";
  const billing = `https://business.facebook.com/billing_hub/payment_settings${act ? `?asset_id=${act}` : ""}`;
  return (
    <Card id="primeiros-passos" data-testid="primeiros-passos">
      <h2 className="font-display text-base font-semibold text-ink">Primeiros passos na Meta</h2>
      <p className="mt-1 text-sm text-ink-soft">
        Feitos uma vez por empresa, antes de criar campanhas pelo sistema. Pagamento, página e app ficam na
        Meta, porque ela não libera isso para sistemas externos. Os links abrem a tela certa da Meta em nova
        aba. Nada disso gera cobrança: campanhas criadas aqui nascem pausadas.
      </p>
      <ul className="mt-4 grid gap-3">
        <Step
          n={1}
          ok={s.connected && s.manage}
          title="Conectar a Meta com permissão de gerenciar anúncios"
          why="É o que deixa o sistema ler e criar campanhas na sua conta."
        >
          <li>
            Nesta tela, no quadro <strong>Conexão com a Meta</strong>, clique em{" "}
            <strong>Conectar com a Meta</strong> (ou <strong>Conectar de novo</strong>).
          </li>
          <li>Entre com o Facebook de quem administra a conta de anúncios.</li>
          <li>
            Na tela da Meta, mantenha <strong>todas</strong> as opções marcadas (anúncios, páginas e
            Instagram) e clique em <strong>Salvar</strong>.
          </li>
          <li>Ao voltar, confira em “Permissões concedidas” se gerenciar anúncios está com ✓.</li>
        </Step>

        <Step
          n={2}
          ok={s.account ? s.account.active : false}
          title={s.account ? `Conta de anúncios em uso: ${s.account.name}` : "Escolher a conta de anúncios"}
          why="A conta que paga e veicula os anúncios desta empresa."
        >
          <li>
            No quadro <strong>Conta de anúncios da empresa</strong>, clique em{" "}
            <strong>Usar esta conta</strong> na conta certa.
          </li>
          <li>
            Se a conta aparece como desativada ou não aparece, confira no{" "}
            <Out href="https://business.facebook.com/settings/ad-accounts">
              Gerenciador de Negócios › Contas de anúncios
            </Out>{" "}
            se ela está ativa e se o seu usuário tem acesso total.
          </li>
          <li>
            Depois clique em <strong>Atualizar lista de contas</strong> aqui no sistema.
          </li>
        </Step>

        <Step
          n={3}
          ok={null}
          title="Forma de pagamento na conta de anúncios"
          why="Sem ela, a Meta recusa criar o anúncio, mesmo pausado. O sistema não consegue conferir: veja na Meta."
        >
          <li>
            Abra a <Out href={billing}>Central de Cobranças e Pagamentos</Out>.
          </li>
          <li>
            No topo, confira se a conta selecionada é{" "}
            <strong>{s.account?.name ?? "a conta de anúncios da empresa"}</strong>.
          </li>
          <li>
            Em <strong>Pagamentos automáticos</strong>, clique em{" "}
            <strong>Adicionar forma de pagamento</strong> (cartão de crédito ou Pix) e salve.
          </li>
          <li>
            Ter saldo não basta: a forma de pagamento precisa estar cadastrada. Créditos de anúncio vencidos
            não contam. Cadastrar não cobra nada.
          </li>
        </Step>

        <Step
          n={4}
          ok={null}
          title="Autenticação de dois fatores no Facebook"
          why="Sem ela, a Meta pode travar a criação de anúncios com o aviso “Autentique sua conta”. O sistema não consegue conferir: veja na Meta."
        >
          <li>
            Abra a{" "}
            <Out href="https://accountscenter.facebook.com/password_and_security/two_factor">
              Central de Contas › Autenticação de dois fatores
            </Out>{" "}
            com o Facebook de quem administra a conta de anúncios.
          </li>
          <li>Escolha o perfil, ative por app autenticador ou SMS e confirme o código.</li>
          <li>
            Se a Meta pedir para autenticar, abra o{" "}
            <Out href="https://adsmanager.facebook.com/adsmanager/manage/campaigns">
              Gerenciador de Anúncios
            </Out>
            , clique no aviso do topo e siga os passos.
          </li>
          <li>
            Se o Gerenciador não abrir, use a{" "}
            <Out href="https://www.facebook.com/accountquality">Qualidade da conta</Out>: ela mostra a trava e
            o botão para confirmar a identidade.
          </li>
          <li>Espere uns 10 minutos antes de tentar criar a campanha de novo.</li>
        </Step>

        <Step
          n={5}
          ok={s.connected ? s.pagePermission : false}
          title="Permissão para anunciar pela página"
          why="Sem ela, a Meta recusa o criativo do anúncio."
        >
          <li>
            Quem cuida do app da Meta: abra{" "}
            <Out href="https://developers.facebook.com/apps">Meta para Desenvolvedores › Meus apps</Out> e
            entre no app do Traffic Manager Pro.
          </li>
          <li>
            Em <strong>Login do Facebook para Empresas › Configurações</strong>, edite a configuração em uso e
            inclua as permissões <code>pages_show_list</code>, <code>pages_read_engagement</code>,{" "}
            <code>pages_manage_ads</code> e <code>instagram_basic</code>. Salve.
          </li>
          <li>
            Volte aqui, clique em <strong>Conectar de novo</strong> e, na Meta, marque a página da empresa.
          </li>
        </Step>

        <Step
          n={6}
          ok={s.page}
          title="Página do Facebook ligada à conta"
          why="A página é quem assina os anúncios."
        >
          <li>
            Abra o{" "}
            <Out href="https://business.facebook.com/settings/pages">Gerenciador de Negócios › Páginas</Out>.
          </li>
          <li>
            Se a página não estiver na lista, clique em <strong>Adicionar › Adicionar uma página</strong> e
            informe o nome ou o link dela.
          </li>
          <li>
            Abra a página na lista e, em <strong>Ativos conectados</strong>, ligue a conta de anúncios
            {s.account ? ` ${s.account.name}` : ""}.
          </li>
          <li>
            Depois clique em <strong>Conectar de novo</strong> aqui, para o sistema enxergar a página.
          </li>
        </Step>

        <Step
          n={7}
          ok={s.instagram === false ? false : s.instagram}
          optional
          title="Instagram ligado à página"
          why="Para o anúncio aparecer com o perfil do Instagram. Sem ele, aparece com a página do Facebook."
        >
          <li>
            Abra o{" "}
            <Out href="https://business.facebook.com/settings/instagram-account-v2s">
              Gerenciador de Negócios › Contas do Instagram
            </Out>
            .
          </li>
          <li>
            Clique em <strong>Adicionar</strong> e entre com o usuário e a senha do Instagram da empresa
            (precisa ser conta profissional).
          </li>
          <li>
            Em <strong>Ativos conectados</strong>, ligue a página e a conta de anúncios. Depois clique em{" "}
            <strong>Conectar de novo</strong> aqui.
          </li>
        </Step>

        <Step
          n={8}
          ok={null}
          title="App da Meta em modo público (Live)"
          why="Em modo de desenvolvimento, a Meta recusa o anúncio. É feito uma vez, por quem cuida do app."
        >
          <li>
            Abra <Out href="https://developers.facebook.com/apps">Meta para Desenvolvedores › Meus apps</Out>{" "}
            e entre no app do Traffic Manager Pro.
          </li>
          <li>
            Em <strong>Configurações do app › Básico</strong>, preencha a política de privacidade{" "}
            <code className="break-all">{appUrl}/privacidade</code>, a exclusão de dados{" "}
            <code className="break-all">{appUrl}/privacidade#exclusao</code>, a categoria e o ícone. Salve.
          </li>
          <li>
            No topo, mude <strong>Modo do app</strong> de Desenvolvimento para <strong>Publicado</strong>.
          </li>
        </Step>

        <Step
          n={9}
          ok={s.pixel}
          optional
          title="Pixel (conjunto de dados) informado"
          why="Necessário só para os objetivos Cadastros e Vendas, para a Meta saber quem converteu."
        >
          <li>
            Abra o{" "}
            <Out href="https://business.facebook.com/events_manager2/list/dataset">
              Gerenciador de Eventos
            </Out>{" "}
            e escolha o conjunto de dados (pixel) do site.
          </li>
          <li>Copie o número de identificação (ID) que aparece abaixo do nome.</li>
          <li>
            Cole em <In href="/admin/trafego/conversoes">Gestor de Tráfego › Conversões</In> e salve.
          </li>
        </Step>
      </ul>
    </Card>
  );
}

/** Etapas obrigatórias que o sistema consegue conferir e ainda faltam (para o aviso da Nova campanha). */
export function missingMetaSteps(s: MetaSetupStatus): string[] {
  const out: string[] = [];
  if (!(s.connected && s.manage)) out.push("conectar a Meta com permissão de gerenciar anúncios");
  if (!s.account?.active) out.push("escolher uma conta de anúncios ativa");
  if (s.connected && !s.pagePermission) out.push("autorizar o anúncio pela página");
  if (s.page === false) out.push("ligar a página do Facebook à conta");
  return out;
}
