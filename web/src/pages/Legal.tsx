import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ApiError, post } from '../api';
import { LEGAL, versaoBR } from '../legal';
import { useSession } from '../session';

// Termos de Uso, Política de Privacidade (com cookies), rodapé com os dados da empresa e o checkbox de aceite.
// RASCUNHO: os textos precisam de revisão por advogado. Os dados da empresa vêm de ../legal.ts.

/* ---------- rodapé com os dados da empresa (telas de entrada, app e páginas legais) ---------- */
export function LegalFooter() {
  return (
    <footer className="legal-foot small muted">
      <div>{LEGAL.produto} é um serviço de {LEGAL.razaoSocial} · CNPJ {LEGAL.cnpj}</div>
      <div>{LEGAL.endereco} · {LEGAL.email} · {LEGAL.telefone}</div>
      <nav aria-label="Documentos legais"><Link to="/termos">Termos de Uso</Link> · <Link to="/privacidade">Política de Privacidade</Link> · <Link to="/termos#cookies">Cookies</Link></nav>
    </footer>
  );
}

/* ---------- aviso de coleta + checkbox obrigatório (cadastro e convite) ---------- */
export function TermsConsent({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="stack" style={{ gap: '.5rem' }}>
      <p className="small muted" style={{ margin: 0 }}>
        Usamos seu nome e e-mail para criar e proteger sua conta e para avisos sobre o serviço. Registramos acessos (data, hora e IP) por segurança.
        Não vendemos seus dados nem usamos cookies de publicidade. Detalhes na <a href="/privacidade" target="_blank" rel="noopener">Política de Privacidade</a>.
      </p>
      <label className="row small" style={{ alignItems: 'flex-start', gap: '.5rem' }}>
        <input type="checkbox" required checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ width: 'auto', marginTop: '.2rem' }} />
        <span>Li e aceito os <a href="/termos" target="_blank" rel="noopener">Termos de Uso</a> e a <a href="/privacidade" target="_blank" rel="noopener">Política de Privacidade</a>.</span>
      </label>
    </div>
  );
}

/* ---------- aviso para contas que ainda não aceitaram a versão em vigor ---------- */
export function TermsUpdateBanner() {
  const { session, refresh } = useSession();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const t = session?.terms;
  if (!t || t.version === t.current) return null;
  const accept = async () => {
    setBusy(true); setErr('');
    try { await post('/api/auth/accept-terms', { acceptTerms: true }); await refresh(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Não foi possível registrar o aceite.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="updbar" role="status">
      {t.version ? 'Os Termos de Uso e a Política de Privacidade foram atualizados.' : 'Publicamos os Termos de Uso e a Política de Privacidade do ImobFlow.'}{' '}
      Leia os <Link to="/termos">Termos</Link> e a <Link to="/privacidade">Política</Link>.{' '}
      <button className="btn small" disabled={busy} onClick={accept}>{busy ? 'Registrando…' : 'Li e aceito'}</button>
      {err && <span role="alert"> {err}</span>}
    </div>
  );
}

/* ---------- moldura das páginas públicas ---------- */
function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  const { session } = useSession(); const loc = useLocation();
  useEffect(() => {
    document.title = `${title} — ${LEGAL.produto}`;
    const id = loc.hash.slice(1);
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView(), 0); else window.scrollTo(0, 0);
  }, [title, loc.hash]);
  return (
    <div className="legal">
      <div className="row" style={{ marginBottom: '1rem' }}>
        <Link to={session ? '/' : '/entrar'} className="brand"><span className="brand-mark">IF</span>{LEGAL.produto}</Link>
        <Link className="right small" to={session ? '/' : '/entrar'}>{session ? 'Voltar ao app' : 'Entrar'}</Link>
      </div>
      <article className="card stack">
        <h1 style={{ margin: 0 }}>{title}</h1>
        <p className="small muted" style={{ margin: 0 }}>Versão de {versaoBR()}.</p>
        {children}
      </article>
      <LegalFooter />
    </div>
  );
}

const Empresa = () => <>{LEGAL.razaoSocial}, CNPJ {LEGAL.cnpj}, com endereço em {LEGAL.endereco}</>;
const Contato = () => <>pelo e-mail <b>{LEGAL.emailEncarregado}</b> (Encarregado de Dados: {LEGAL.encarregado})</>;

/* ---------- Política de Privacidade ---------- */
export function PrivacyPage() {
  return (
    <LegalPage title="Política de Privacidade">
      <p>Esta política explica quais dados pessoais o {LEGAL.produto} trata, para quê, com quem compartilha e como você exerce seus direitos, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018, LGPD).</p>

      <h2>1. Quem é o responsável</h2>
      <p>O {LEGAL.produto} é oferecido por <Empresa />. Fale conosco sobre privacidade <Contato />.</p>

      <h2>2. Papéis de cada um</h2>
      <ul>
        <li><b>Dados da sua conta</b> (quem usa o app): somos os <b>controladores</b>.</li>
        <li><b>Dados que a imobiliária cadastra ou recebe</b> (clientes, proprietários, interessados, contratos e contatos dos sites): a <b>imobiliária é a controladora</b> e nós somos <b>operadores</b>, tratando esses dados só para prestar o serviço e conforme as instruções dela.</li>
      </ul>

      <h2 id="coleta">3. Quais dados coletamos</h2>
      <ul>
        <li><b>Cadastro:</b> nome da imobiliária, seu nome, e-mail e senha. A senha é guardada apenas em forma cifrada (hash) e ninguém consegue lê-la.</li>
        <li><b>Uso e segurança:</b> registro de entradas e de ações importantes (data, hora, endereço IP e o que foi feito) e o cookie de sessão.</li>
        <li><b>Conteúdo que você cadastra:</b> pessoas, imóveis, fotos, negócios, agenda, contratos, documentos e o conteúdo do site e do cartão digital.</li>
        <li><b>Visitantes dos sites dos corretores</b> (<a href="#visitantes">seção 9</a>): nome, telefone, e-mail, mensagem, preferências de busca, o texto da autorização aceita e o IP em forma cifrada para evitar abuso.</li>
        <li><b>Endereços para o mapa:</b> o endereço digitado em "Localizar pelo endereço" é enviado ao serviço de mapas OpenStreetMap (Nominatim). Nenhum dado de pessoas é enviado.</li>
      </ul>
      <p>Não usamos Google Analytics, Meta Pixel nem outras ferramentas de rastreamento ou publicidade.</p>

      <h2>4. Para que usamos e com qual base legal</h2>
      <ul>
        <li><b>Prestar o serviço</b> (criar a conta, guardar e mostrar seus cadastros, publicar seu site): execução de contrato (art. 7º, V).</li>
        <li><b>Segurança, prevenção a fraudes e trilha de auditoria</b>: legítimo interesse (art. 7º, IX) e cumprimento de obrigação legal (art. 7º, II, e Marco Civil da Internet).</li>
        <li><b>Avisos sobre a conta</b> (recuperação de senha, convites, mudanças nestes documentos): execução de contrato.</li>
        <li><b>Contatos recebidos pelos sites</b>: consentimento do visitante (art. 7º, I), coletado pela imobiliária no formulário.</li>
      </ul>

      <h2>5. Com quem compartilhamos</h2>
      <p>Não vendemos nem alugamos dados pessoais. Compartilhamos apenas com fornecedores necessários para o serviço funcionar:</p>
      <ul>
        <li><b>Cloudflare</b>: hospedagem, entrega das páginas e, quando ligada, verificação anti-robô (Turnstile) nos formulários.</li>
        <li><b>Neon</b>: banco de dados.</li>
        <li><b>Resend</b>: envio de e-mails transacionais, quando ativado.</li>
        <li><b>OpenStreetMap</b>: mapas e busca de endereços.</li>
      </ul>
      <p>Também podemos fornecer dados a autoridades quando a lei ou uma ordem judicial exigir.</p>

      <h2>6. Transferência internacional</h2>
      <p>Alguns desses fornecedores podem processar dados fora do Brasil. Nesses casos, adotamos as salvaguardas previstas no art. 33 da LGPD, como cláusulas contratuais com o fornecedor.</p>

      <h2>7. Por quanto tempo guardamos</h2>
      <ul>
        <li>Dados da conta e conteúdo: enquanto a conta existir. Ao excluir a conta de administrador (Minha conta → Excluir), a imobiliária e todos os dados são apagados.</li>
        <li>Registros de acesso: pelo prazo exigido em lei (no mínimo 6 meses, Marco Civil da Internet).</li>
        <li>Cópias de segurança: até expirarem, conforme a política do provedor do banco.</li>
        <li>Contatos dos sites: definido pela imobiliária, que pode apagá-los a qualquer momento.</li>
      </ul>

      <h2>8. Seus direitos</h2>
      <p>Você pode pedir confirmação de que tratamos seus dados, acesso, correção, anonimização, bloqueio ou eliminação, portabilidade, informação sobre compartilhamento e revogação do consentimento (art. 18 da LGPD).</p>
      <ul>
        <li>No app, você mesmo pode corrigir seus dados e excluir a conta em <b>Minha conta</b>.</li>
        <li>Para os demais pedidos, escreva {<Contato />}. Respondemos no prazo legal.</li>
        <li>Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</li>
      </ul>

      <h2 id="visitantes">9. Visitantes dos sites e cartões dos corretores</h2>
      <p>Os sites (endereços <code>/v/…</code>), cartões digitais e páginas de imóveis são da imobiliária ou do corretor que os publicou. Quem decide o uso dos dados enviados nos formulários é essa imobiliária, identificada no rodapé do site. O formulário só é enviado se você marcar a autorização, e o texto aceito fica registrado. Para exercer seus direitos, procure a imobiliária; se não conseguir, escreva {<Contato />} que encaminhamos o pedido. A imobiliária pode exportar ou anonimizar seus dados pelo sistema.</p>

      <h2>10. Segurança</h2>
      <p>Usamos conexão cifrada (HTTPS), senhas cifradas, cookie de sessão protegido (httpOnly), permissões por função validadas no servidor, separação dos dados de cada imobiliária e bloqueio de acesso direto às tabelas do banco. Nenhum sistema é totalmente imune; se houver incidente com risco relevante, avisaremos os afetados e a ANPD conforme a lei.</p>

      <h2>11. Cookies</h2>
      <p>Usamos apenas cookies e armazenamento local essenciais. A lista completa está nos <Link to="/termos#cookies">Termos de Uso, seção Cookies</Link>.</p>

      <h2>12. Menores de idade</h2>
      <p>O {LEGAL.produto} é destinado a profissionais e empresas e não deve ser usado por menores de 18 anos.</p>

      <h2>13. Mudanças nesta política</h2>
      <p>Quando esta política mudar, a data acima será atualizada e você verá um aviso no app para ler e aceitar a nova versão.</p>
    </LegalPage>
  );
}

/* ---------- Termos de Uso (com a seção de cookies) ---------- */
export function TermsPage() {
  return (
    <LegalPage title="Termos de Uso">
      <p>Estes termos regem o uso do {LEGAL.produto}, oferecido por <Empresa />. Ao criar uma conta ou aceitar um convite, você declara que leu e concorda com estes termos e com a <Link to="/privacidade">Política de Privacidade</Link>.</p>

      <h2>1. O serviço</h2>
      <p>O {LEGAL.produto} é um sistema on-line para imobiliárias e corretores organizarem pessoas, imóveis, negócios, agenda, contratos e documentos, e publicarem site, vitrine e cartão digital.</p>

      <h2>2. Conta e acesso</h2>
      <ul>
        <li>É preciso ter 18 anos ou mais e informar dados verdadeiros.</li>
        <li>Guarde sua senha em sigilo. Você responde pelo que for feito com a sua conta.</li>
        <li>O administrador da imobiliária responde pelos usuários que convidar e pelas permissões que der a eles.</li>
      </ul>

      <h2>3. Responsabilidades da imobiliária</h2>
      <ul>
        <li>Ter base legal (por exemplo, consentimento ou contrato) para cadastrar dados de clientes e proprietários, e atender aos pedidos dos titulares.</li>
        <li>Publicar apenas imóveis que esteja autorizada a anunciar, com informações corretas e o registro profissional (CRECI) exigido.</li>
        <li>Não usar o serviço para spam, fraude, conteúdo ilegal ou para tentar acessar dados de outras imobiliárias.</li>
      </ul>

      <h2>4. Preço, renovação e cancelamento</h2>
      <ul>
        <li>Hoje o {LEGAL.produto} é <b>gratuito</b> e não há cobrança nem renovação automática.</li>
        <li>Se um plano pago for criado, o preço, a periodicidade, as regras de renovação, de cancelamento e de reembolso serão mostrados antes de qualquer cobrança, e nada será cobrado sem a sua contratação expressa.</li>
        <li>Você pode encerrar o uso a qualquer momento em <b>Minha conta → Excluir conta</b>.</li>
      </ul>

      <h2>5. Seus dados e o nosso papel</h2>
      <p>O conteúdo que você cadastra é seu. Nós o tratamos como operadores, apenas para prestar o serviço, conforme a <Link to="/privacidade">Política de Privacidade</Link>. Você pode exportar os dados de cada titular e excluir a conta quando quiser.</p>

      <h2>6. Disponibilidade</h2>
      <p>Trabalhamos para manter o serviço no ar e seguro, mas podem ocorrer interrupções para manutenção ou por falhas de fornecedores. Recomendamos guardar cópias dos documentos importantes.</p>

      <h2>7. Propriedade intelectual</h2>
      <p>O software, a marca e o layout do {LEGAL.produto} pertencem a {LEGAL.razaoSocial}. O uso do serviço não transfere esses direitos.</p>

      <h2>8. Limitação de responsabilidade</h2>
      <p>Não respondemos pelo conteúdo cadastrado ou publicado pelas imobiliárias nem pelos negócios feitos entre elas e seus clientes, ressalvados os direitos garantidos pelo Código de Defesa do Consumidor.</p>

      <h2>9. Suspensão</h2>
      <p>Podemos suspender contas que violem estes termos ou a lei, avisando o motivo sempre que possível.</p>

      <h2>10. Mudanças nos termos</h2>
      <p>Se os termos mudarem, a data acima será atualizada e você verá um aviso no app para ler e aceitar a nova versão.</p>

      <h2 id="cookies">11. Cookies e armazenamento local</h2>
      <p>Usamos apenas o que é <b>essencial</b> para o app funcionar. Não usamos cookies de publicidade, de análise de audiência nem pixels de rastreamento. Por isso não pedimos consentimento para cookies; se um dia passarmos a usar algo assim, pediremos sua autorização antes.</p>
      <div style={{ overflowX: 'auto' }}>
        <table className="legal-table">
          <thead><tr><th>Nome</th><th>Tipo</th><th>Para quê</th><th>Duração</th></tr></thead>
          <tbody>
            <tr><td><code>imobflow_sid</code></td><td>Cookie essencial</td><td>Manter você conectado com segurança (não pode ser lido por scripts)</td><td>Até {LEGAL.sessaoDias} dias ou até sair</td></tr>
            <tr><td><code>imobflow:view</code></td><td>Armazenamento local</td><td>Lembrar se a lista de imóveis aparece em grade ou lista</td><td>Até você limpar o navegador</td></tr>
            <tr><td><code>imf:…</code></td><td>Armazenamento local (sites dos corretores)</td><td>Favoritos e comparação de imóveis, só no seu aparelho</td><td>Até você limpar o navegador</td></tr>
            <tr><td>Cache do app</td><td>Service worker</td><td>Abrir o app instalado mais rápido e mostrar aviso quando estiver sem internet</td><td>Até a próxima versão do app</td></tr>
            <tr><td>Cloudflare Turnstile</td><td>Cookie de segurança de terceiro</td><td>Quando ligado, verificar que o formulário não foi enviado por robô</td><td>Definida pela Cloudflare</td></tr>
          </tbody>
        </table>
      </div>
      <p className="small muted">Você pode apagar cookies e o armazenamento local nas configurações do navegador. Sem o cookie de sessão não é possível entrar no app.</p>

      <h2>12. Lei e foro</h2>
      <p>Estes termos seguem a lei brasileira. Fica eleito o foro de {LEGAL.foro}, ressalvado o direito do consumidor de propor ações no foro do seu domicílio.</p>

      <h2>13. Contato</h2>
      <p>{LEGAL.razaoSocial} · {LEGAL.email} · {LEGAL.telefone} · {LEGAL.endereco}.</p>
    </LegalPage>
  );
}
