import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, del, get, post } from '../api';
import { useToast } from '../ui';
import { Field } from '../ui';
import { useSession } from '../session';
import { L } from '../format';

function Security() {
  const toast = useToast();
  const [mfa, setMfa] = useState<{ enabled: boolean; required: boolean } | null>(null);
  const [sess, setSess] = useState<any[]>([]);
  const [setup, setSetup] = useState<{ secret: string; otpauth: string } | null>(null);
  const [code, setCode] = useState(''); const [pw, setPw] = useState(''); const [rec, setRec] = useState<string[] | null>(null); const [err, setErr] = useState('');
  const load = () => { get('/api/auth/mfa').then(setMfa).catch(() => {}); get('/api/auth/sessions').then(setSess).catch(() => {}); };
  useEffect(load, []);
  const run = async (fn: () => Promise<void>) => { setErr(''); try { await fn(); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Não foi possível concluir.'); } };
  if (!mfa) return null;
  return (
    <section className="card stack">
      <h2>Segurança</h2>
      <h3 style={{ margin: 0 }}>Verificação em duas etapas {mfa.enabled ? '(ativa)' : '(desativada)'}</h3>
      {!mfa.enabled && mfa.required && <div className="alert err" role="alert">Administradores devem ativar a verificação em duas etapas: ela protege os dados dos seus clientes.</div>}
      {!mfa.enabled && !setup && <button className="btn" onClick={() => run(async () => setSetup(await post('/api/auth/mfa/setup')))}>Ativar com aplicativo autenticador</button>}
      {setup && <>
        <p className="small" style={{ margin: 0 }}>Abra um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Authy…), escolha “inserir chave” e digite: <b style={{ userSelect: 'all' }}>{setup.secret}</b></p>
        <Field label="Código de 6 dígitos mostrado no app"><input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <button className="btn primary" onClick={() => run(async () => { const r = await post('/api/auth/mfa/enable', { code }); setRec(r.recovery); setSetup(null); setCode(''); load(); })}>Confirmar e ativar</button>
      </>}
      {rec && <div className="alert" role="status"><b>Guarde estes códigos de recuperação</b> (cada um funciona uma vez; não serão mostrados de novo):<pre style={{ margin: '.4rem 0 0' }}>{rec.join('\n')}</pre></div>}
      {mfa.enabled && <>
        <Field label="Para desativar: senha"><input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Field label="e código do app (ou de recuperação)"><input value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <button className="btn" disabled={!pw || !code} onClick={() => run(async () => { await post('/api/auth/mfa/disable', { password: pw, code }); setPw(''); setCode(''); setRec(null); toast('Verificação em duas etapas desativada'); load(); })}>Desativar</button>
      </>}
      <h3 style={{ margin: '.6rem 0 0' }}>Aparelhos conectados</h3>
      <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {sess.map((x) => <li key={x.id} className="row small">
          <span>{x.current ? <b>Este aparelho · </b> : null}{x.device || 'Aparelho desconhecido'} · IP {x.ip ?? '—'} · último uso {new Date(x.last_seen_at).toLocaleString('pt-BR')}</span>
          {!x.current && <button className="btn right" onClick={() => run(async () => { await del('/api/auth/sessions/' + x.id); load(); })}>Encerrar</button>}
        </li>)}
      </ul>
      {sess.length > 1 && <button className="btn" onClick={() => run(async () => { const r = await post('/api/auth/sessions/revoke-others'); toast(`${r.encerradas} sessão(ões) encerrada(s)`); load(); })}>Encerrar todas as outras sessões</button>}
      {err && <div className="alert err" role="alert">{err}</div>}
    </section>
  );
}

export default function Account() {
  const { session, refresh } = useSession(); const nav = useNavigate();
  const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const isAdmin = session!.user.role === 'admin';
  const toast = useToast(); const [days, setDays] = useState('365'); const [pErr, setPErr] = useState('');
  const purge = async () => { setPErr(''); try { const r = await post('/api/privacy/purge-leads', { older_than_days: Number(days) }); toast(`${r.apagados} contato(s) do site apagado(s)`); } catch (e) { setPErr(e instanceof ApiError ? (e.body?.fields?.[0]?.message ?? e.message) : 'Erro'); } };
  const [cur, setCur] = useState(''); const [np, setNp] = useState(''); const [np2, setNp2] = useState(''); const [cErr, setCErr] = useState(''); const [cBusy, setCBusy] = useState(false);
  const change = async () => {
    setCErr('');
    if (np !== np2) { setCErr('A confirmação não bate com a nova senha.'); return; }
    setCBusy(true);
    try { await post('/api/auth/password', { current: cur, password: np }); setCur(''); setNp(''); setNp2(''); toast('Senha alterada. Outros aparelhos foram desconectados.'); }
    catch (e) { setCErr(e instanceof ApiError ? e.message : 'Não foi possível trocar a senha.'); }
    finally { setCBusy(false); }
  };
  const remove = async () => {
    setErr(''); setBusy(true);
    try { await post('/api/auth/account/delete', { password, confirm }); await refresh(); nav('/entrar'); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Não foi possível excluir a conta.'); setBusy(false); }
  };
  return (
    <>
      <h1>Minha conta</h1>
      <section className="card stack">
        <h2>Dados</h2>
        <div><b>{session!.user.name}</b><div className="small muted">{session!.user.email} · {L(session!.user.role)} · {session!.org?.name}</div></div>
      </section>
      <section className="card stack">
        <h2>Termos e privacidade</h2>
        <p className="small" style={{ margin: 0 }}>
          {session!.terms?.accepted_at
            ? <>Você aceitou os Termos de Uso e a Política de Privacidade em {new Date(session!.terms.accepted_at).toLocaleDateString('pt-BR')}{session!.terms.version !== session!.terms.current ? ' (há uma versão mais nova para aceitar no aviso do topo)' : ''}.</>
            : <>Você ainda não registrou o aceite dos Termos de Uso e da Política de Privacidade. Use o aviso no topo da tela.</>}
        </p>
        <p className="small" style={{ margin: 0 }}><Link to="/termos">Termos de Uso</Link> · <Link to="/privacidade">Política de Privacidade</Link> · <Link to="/termos#cookies">Cookies</Link> · <Link to="/privacidade#coleta">Quais dados coletamos</Link></p>
      </section>
      <Security />
      <section className="card stack">
        <h2>Trocar senha</h2>
        <Field label="Senha atual"><input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
        <Field label="Nova senha (mín. 10 caracteres, com letras e números)"><input type="password" autoComplete="new-password" value={np} onChange={(e) => setNp(e.target.value)} /></Field>
        <Field label="Repita a nova senha"><input type="password" autoComplete="new-password" value={np2} onChange={(e) => setNp2(e.target.value)} /></Field>
        {cErr && <div className="alert err" role="alert">{cErr}</div>}
        <button className="btn primary" disabled={cBusy || !cur || !np || !np2} onClick={change}>{cBusy ? 'Salvando…' : 'Trocar senha'}</button>
      </section>
      {isAdmin && <section className="card stack">
        <h2>Privacidade (LGPD)</h2>
        <p className="small">Em <b>Pessoas</b>, abra um cadastro para <b>exportar os dados</b> do titular ou <b>anonimizá-lo</b>. Aqui você apaga contatos antigos recebidos pelo site (que não viraram cliente).</p>
        <Field label="Apagar contatos do site mais antigos que (dias, mínimo 30)"><input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ''))} /></Field>
        {pErr && <div className="alert err" role="alert">{pErr}</div>}
        <button className="btn" onClick={purge}>Apagar contatos antigos</button>
        <p className="small muted">Ferramentas de apoio; a política de retenção e as bases legais devem ser definidas com seu advogado. Veja docs/LGPD.md.</p>
      </section>}
      <section className="card stack" style={{ borderColor: 'var(--danger)' }}>
        <h2 style={{ color: 'var(--danger)' }}>Excluir conta</h2>
        {isAdmin
          ? <p>Você é o administrador. Excluir a conta <b>apaga a imobiliária inteira</b>: usuários, pessoas, imóveis, negócios, contratos, fotos, documentos, o site e o cartão. <b>Não há como desfazer.</b></p>
          : <p>Sua conta será desativada e seus dados pessoais (nome e e-mail) removidos. Você perde o acesso imediatamente. Os cadastros que você criou continuam com a imobiliária.</p>}
        <Field label="Sua senha"><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Field label="Para confirmar, digite EXCLUIR"><input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" /></Field>
        {err && <div className="alert err" role="alert">{err}</div>}
        <button className="btn danger" disabled={busy || !password || confirm.trim().toUpperCase() !== 'EXCLUIR'} onClick={remove}>{busy ? 'Excluindo…' : isAdmin ? 'Excluir imobiliária e minha conta' : 'Excluir minha conta'}</button>
      </section>
    </>
  );
}
