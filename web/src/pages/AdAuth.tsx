import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ApiError, del, get, patch, post, upload } from '../api';
import { Async, Empty, Field, Modal, useAsync, useConfirm, useToast } from '../ui';
import { dateBR, dateTimeBR, formatMoneyInput, maskCPFCNPJ, maskPhone, parseMoney } from '../format';

// Autorizações de publicidade de imóveis: lista (menu Documentos), assistente de criação, preenchimento, PDF, envio e anexo do assinado.
/** Data sem hora (AAAA-MM-DD) → DD/MM/AAAA, sem conversão de fuso. */
const isoBR = (s?: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : 'Erro inesperado.');
export const SITUATION: Record<string, [string, string]> = {
  rascunho: ['Rascunho', 'gray'], emitido: ['Emitido', 'warn'], aguardando_assinatura: ['Aguardando assinatura', 'warn'],
  assinado: ['Assinado e anexado', 'ok'], cancelado: ['Cancelado', 'gray'], vencido: ['Vencido', 'bad'],
};
export const Sit = ({ s }: { s: string }) => <span className={`chip ${SITUATION[s]?.[1] ?? 'gray'}`}>{SITUATION[s]?.[0] ?? s}</span>;
const MOD: Record<string, string> = { venda: 'Venda', locacao: 'Locação', arrendamento: 'Arrendamento' };
const EVENT: Record<string, string> = {
  criado: 'Criada', editado: 'Dados alterados', emitido: 'PDF emitido', link_criado: 'Link para o cliente criado', link_revogado: 'Link revogado', enviado: 'Envio ao cliente registrado',
  pdf_baixado_pelo_link: 'Cliente baixou o PDF pelo link', assinado_anexado: 'PDF assinado anexado', assinatura_conferida_manual: 'Assinatura conferida manualmente no validador oficial',
  cancelado: 'Cancelada', nova_versao_criada: 'Nova versão criada',
};
const VIA: Record<string, string> = { whatsapp: 'WhatsApp', email: 'e-mail', compartilhamento: 'compartilhamento do aparelho', link: 'link copiado', manual: 'envio manual' };
const TABS: [string, string][] = [['pendentes', 'Pendentes de assinatura'], ['assinadas', 'Assinadas'], ['rascunho', 'Rascunhos'], ['vencidas', 'Vencidas'], ['canceladas', 'Canceladas'], ['todas', 'Histórico de documentos']];

// ---------- lista ----------
export function AdAuthList() {
  const [sp, setSp] = useSearchParams(); const f = sp.get('f') ?? 'pendentes';
  const list = useAsync(() => get(`/api/ad-auth${f === 'todas' ? '' : `?situation=${f}`}`), [f]);
  return (
    <div className="stack">
      <div className="row"><h1>Autorizações de publicidade de imóveis</h1><Link className="btn primary right" to="/documentos/nova">+ Nova autorização</Link></div>
      <div className="chips" role="tablist">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={f === k} className={`btn small ${f === k ? 'primary' : ''}`} onClick={() => setSp({ f: k })}>{l}{list.data?.counts && k !== 'todas' ? ` (${list.data.counts[k] ?? 0})` : ''}</button>)}</div>
      <Async state={list}>{(d: any) => !d.items.length ? <Empty>Nenhuma autorização {f === 'todas' ? 'criada ainda' : 'nesta situação'}.</Empty> : <AuthItems items={d.items} showClient />}</Async>
    </div>
  );
}
function AuthItems({ items, showClient }: { items: any[]; showClient?: boolean }) {
  return <div className="list">{items.map((a) => (
    <Link className="item" key={a.id} to={`/documentos/${a.id}`} style={{ alignItems: 'flex-start', color: 'inherit', textDecoration: 'none' }}>
      <div style={{ flex: 1, minWidth: 200 }}>
        <b>{a.number}</b>{showClient && <> · {a.person_name}</>} <Sit s={a.situation} />
        <div className="small muted">{(a.modalities ?? []).map((m: string) => MOD[m]).join(', ') || 'Finalidade não informada'}{a.exclusive ? ' · com exclusividade' : ''}{a.property_title ? ` · ${a.property_code} ${a.property_title}` : ''}</div>
        <div className="small muted">{a.valid_until ? `Válida até ${isoBR(a.valid_until)} · ` : ''}{a.signed_received_at ? `Assinado recebido em ${dateBR(a.signed_received_at)}` : a.issued_at ? `Emitida em ${dateBR(a.issued_at)}` : `Atualizada em ${dateTimeBR(a.updated_at)}`}</div>
      </div>
    </Link>))}</div>;
}

/** Painel na pasta do cliente (Pessoas). */
export function AdAuthPanel({ personId }: { personId: string }) {
  const list = useAsync(() => get(`/api/ad-auth?person_id=${personId}`), [personId]);
  const c = list.data?.counts;
  return (
    <section className="card stack" id="autorizacoes-cliente">
      <div className="row"><h2>Autorizações de publicidade de imóveis</h2><Link className="btn small primary right" to={`/documentos/nova?pessoa=${personId}`}>+ Nova autorização</Link></div>
      {c && (c.pendentes > 0 || c.vencidas > 0) && <div className="alert warn small">{c.pendentes > 0 && <>{c.pendentes} aguardando o documento assinado. </>}{c.vencidas > 0 && <>{c.vencidas} vencida(s).</>}</div>}
      <Async state={list}>{(d: any) => !d.items.length ? <Empty>Nenhuma autorização para este cliente.</Empty> : <AuthItems items={d.items} />}</Async>
    </section>
  );
}

// ---------- nova: escolher cliente e imóvel ----------
export function AdAuthNew() {
  const [sp] = useSearchParams(); const nav = useNavigate(); const toast = useToast();
  const [personId, setPersonId] = useState(sp.get('pessoa') ?? ''); const [propId, setPropId] = useState(sp.get('imovel') ?? '');
  const [qText, setQ] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const people = useAsync(() => (personId ? Promise.resolve(null) : get(`/api/people?pageSize=20${qText ? `&q=${encodeURIComponent(qText)}` : ''}`)), [qText, personId]);
  const person = useAsync(() => (personId ? get(`/api/people/${personId}`) : Promise.resolve(null)), [personId]);
  const props = useAsync(() => get('/api/properties?pageSize=100'), []);
  const sorted = useMemo(() => [...(props.data?.items ?? [])].sort((a: any, b: any) => Number(b.owner_person_id === personId) - Number(a.owner_person_id === personId)), [props.data, personId]);
  const go = async () => {
    setBusy(true); setErr('');
    try { const r = await post('/api/ad-auth', { person_id: personId, property_id: propId || null }); toast(`Rascunho ${r.number} criado com os dados do cadastro`); nav(`/documentos/${r.id}`); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <h1>Nova autorização de publicidade</h1>
      <section className="card stack"><h2>Etapa 1 — Cliente (contratante)</h2>
        {personId ? <Async state={person}>{(p: any) => p && <div className="row"><b>{p.name}</b><span className="muted small">{p.document ?? 'sem CPF/CNPJ no cadastro'}</span>{!sp.get('pessoa') && <button className="btn small right" onClick={() => { setPersonId(''); setPropId(''); }}>Trocar</button>}</div>}</Async>
          : <><Field label="Buscar cliente pelo nome, CPF/CNPJ ou telefone"><input value={qText} onChange={(e) => setQ(e.target.value)} placeholder="Digite para buscar" autoFocus /></Field>
            <Async state={people}>{(d: any) => !d?.items?.length ? <Empty>Nenhum cliente encontrado. <Link to="/pessoas">Cadastre em Pessoas</Link> e volte aqui.</Empty> :
              <div className="list">{d.items.map((p: any) => <button key={p.id} className="item" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setPersonId(p.id)}><b>{p.name}</b><span className="small muted">{(p.roles ?? []).join(', ')}</span></button>)}</div>}</Async></>}
      </section>
      {personId && <section className="card stack"><h2>Etapa 2 — Imóvel</h2>
        <Field label="Imóvel (opcional: preenche tipo, endereço e valores)" hint="Os imóveis em que este cliente é proprietário aparecem primeiro. Imóvel ainda não cadastrado? Deixe em branco e preencha à mão."><select value={propId} onChange={(e) => setPropId(e.target.value)}><option value="">— preencher manualmente —</option>{sorted.map((p: any) => <option key={p.id} value={p.id}>{p.owner_person_id === personId ? '★ ' : ''}{p.code} · {p.title}</option>)}</select></Field>
        {err && <div className="alert err" role="alert">{err}</div>}
        <button className="btn primary" disabled={busy} onClick={go}>{busy ? 'Criando…' : 'Continuar para o preenchimento'}</button>
      </section>}
    </div>
  );
}

// ---------- detalhe: preencher, conferir, emitir, enviar, anexar ----------
export function AdAuthDetail() {
  const { id } = useParams(); const st = useAsync(() => get(`/api/ad-auth/${id}`), [id]);
  const meta = useAsync(() => get('/api/ad-auth/meta'), []);
  return <Async state={st}>{(a: any) => <Async state={meta}>{(m: any) => <AuthView a={a} meta={m} reload={st.reload} />}</Async>}</Async>;
}

const STEPS = ['Preencher', 'Conferir', 'Gerar PDF', 'Enviar ao cliente', 'Receber assinado', 'Anexado à pasta'];
function stepOf(a: any) { return a.status === 'rascunho' ? 0 : a.status === 'emitido' ? 3 : a.status === 'aguardando_assinatura' ? 4 : a.status === 'assinado' ? 5 : -1; }

function AuthView({ a, meta, reload }: { a: any; meta: any; reload: () => void }) {
  const toast = useToast(); const nav = useNavigate(); const { ask, node } = useConfirm();
  const [cancel, setCancel] = useState(false);
  const emitted = a.files.find((f: any) => f.kind === 'emitido');
  const newVersion = async () => { try { const r = await post(`/api/ad-auth/${a.id}/new-version`); toast(`Rascunho ${r.number} criado com os mesmos dados`); nav(`/documentos/${r.id}`); } catch (e) { toast(errMsg(e)); } };
  const removeDraft = async () => { if (await ask('Excluir este rascunho? Ele nunca foi emitido.', 'Excluir')) { try { await del(`/api/ad-auth/${a.id}`); toast('Rascunho excluído'); nav(`/pessoas/${a.person_id}`); } catch (e) { toast(errMsg(e)); } } };
  const step = stepOf(a);
  return (
    <div className="stack" style={{ maxWidth: 900 }}>
      <div className="row" style={{ flexWrap: 'wrap' }}><h1 style={{ margin: 0 }}>{a.number}</h1><Sit s={a.situation} />{a.situation === 'vencido' && <span className="small muted">({SITUATION[a.status]?.[0]})</span>}</div>
      <div className="small muted">Cliente: <Link to={`/pessoas/${a.person_id}`}>{a.person_name}</Link>{a.property_title && <> · Imóvel: <Link to={`/imoveis/${a.property_id}`}>{a.property_code} {a.property_title}</Link></>}{a.valid_until && <> · Prazo: {isoBR(a.valid_from)} a {isoBR(a.valid_until)}</>}</div>
      {a.replaces && <div className="small">Nova versão de <Link to={`/documentos/${a.replaces.id}`}>{a.replaces.number}</Link>.</div>}
      {a.replaced_by && <div className="alert warn small">Existe uma versão mais nova: <Link to={`/documentos/${a.replaced_by.id}`}>{a.replaced_by.number}</Link>.</div>}
      {a.status === 'cancelado' && <div className="alert err small">Cancelada em {dateTimeBR(a.cancelled_at)}. Motivo: {a.cancel_reason}</div>}
      {step >= 0 && <ol className="steps" aria-label="Etapas">{STEPS.map((s, i) => <li key={s} className={i < step ? 'done' : i === step ? 'cur' : ''}>{s}</li>)}</ol>}
      {a.status === 'rascunho' ? <DraftForm a={a} meta={meta} reload={reload} /> : <>
        {emitted && <IssuedBox a={a} file={emitted} meta={meta} reload={reload} />}
        {['emitido', 'aguardando_assinatura', 'assinado'].includes(a.status) && <SignedBox a={a} meta={meta} reload={reload} />}
      </>}
      <section className="card stack"><h2>Histórico</h2>
        <div className="list">{a.events.map((e: any, i: number) => <div className="item small" key={i} style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}><span className="muted">{dateTimeBR(e.created_at)}{e.user_name ? ` · ${e.user_name}` : e.action === 'pdf_baixado_pelo_link' ? ' · cliente' : ''}</span><span style={{ overflowWrap: 'anywhere' }}><b>{EVENT[e.action] ?? e.action}</b>{e.detail?.via ? ` (${VIA[e.detail.via] ?? e.detail.via})` : ''}{e.detail?.arquivo ? ` — ${e.detail.arquivo}` : ''}{e.detail?.motivo ? ` — ${e.detail.motivo}` : ''}{e.detail?.campos?.length ? ` — ${e.detail.campos.length} campo(s)` : ''}{e.detail?.nova ? ` → ${e.detail.nova}` : ''}{e.detail?.nova_versao_de ? ` (nova versão de ${e.detail.nova_versao_de})` : ''}</span></div>)}</div>
      </section>
      <div className="row">
        {a.status === 'rascunho' && <button className="btn danger" onClick={removeDraft}>Excluir rascunho</button>}
        {a.status !== 'rascunho' && !a.replaced_by && <button className="btn" onClick={newVersion}>Nova versão (corrigir dados)</button>}
        {!['rascunho', 'cancelado'].includes(a.status) && <button className="btn danger" onClick={() => setCancel(true)}>Cancelar autorização</button>}
      </div>
      {cancel && <CancelModal id={a.id} onClose={() => setCancel(false)} onDone={() => { setCancel(false); reload(); }} />}
      {node}
    </div>
  );
}

function CancelModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState(''); const [err, setErr] = useState('');
  return <Modal title="Cancelar autorização" onClose={onClose}><div className="stack">
    <p className="small muted">O documento e o histórico continuam guardados; links enviados ao cliente deixam de funcionar.</p>
    <Field label="Motivo"><textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
    {err && <div className="alert err">{err}</div>}
    <button className="btn danger" onClick={async () => { try { await post(`/api/ad-auth/${id}/cancel`, { reason }); onDone(); } catch (e) { setErr(errMsg(e)); } }}>Confirmar cancelamento</button>
  </div></Modal>;
}

const toForm = (data: any, fields: any[]) => {
  const out: Record<string, any> = { ...data, modalidades: String(data.modalidades ?? '').split(',').filter(Boolean) };
  for (const f of fields) if (f.type === 'money' && data[f.key] !== undefined && data[f.key] !== '') out[f.key] = formatMoneyInput(Number(data[f.key]));
  return out;
};

function DraftForm({ a, meta, reload }: { a: any; meta: any; reload: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<Record<string, any>>(() => toForm(a.data, meta.fields));
  const [errors, setErrors] = useState<string[]>(a.errors ?? []); const [busy, setBusy] = useState(false); const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<string | null>(null); const [msg, setMsg] = useState('');
  const set = (k: string, v: any) => { setD((s) => ({ ...s, [k]: v })); setDirty(true); };
  const mods: string[] = d.modalidades ?? [];
  const save = async (quiet = false) => {
    const r = await patch(`/api/ad-auth/${a.id}`, { data: { ...d, modalidades: mods } });
    setErrors(r.errors ?? []); setDirty(false); if (!quiet) toast('Rascunho salvo'); return r;
  };
  const run = async (fn: () => Promise<void>) => { setBusy(true); setMsg(''); try { await fn(); } catch (e) { setMsg(errMsg(e)); if (e instanceof ApiError && Array.isArray((e as any).body?.errors)) setErrors((e as any).body.errors); } finally { setBusy(false); } };
  const show = async () => run(async () => { await save(true); const p = await get(`/api/ad-auth/${a.id}/preview`); setPreview(p.html); setErrors(p.errors); });
  const issue = () => run(async () => {
    const r = await save(true);
    if (r.errors?.length) { setMsg('Corrija os itens abaixo antes de gerar o PDF.'); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    await post(`/api/ad-auth/${a.id}/issue`); toast('Contrato emitido em PDF'); reload();
  });
  const field = (f: any) => {
    const v = d[f.key] ?? ''; const label = `${f.label}${f.required ? ' *' : ' (opcional)'}`;
    const input = f.type === 'textarea' ? <textarea value={v} maxLength={3000} onChange={(e) => set(f.key, e.target.value)} rows={3} />
      : f.type === 'date' ? <input type="date" value={v} onChange={(e) => set(f.key, e.target.value)} />
      : f.type === 'money' ? <input inputMode="decimal" value={v} placeholder="0,00" onChange={(e) => set(f.key, e.target.value.replace(/[^\d.,]/g, ''))} onBlur={(e) => { const n = parseMoney(e.target.value); set(f.key, n == null ? '' : formatMoneyInput(n)); }} />
      : f.type === 'doc' || f.type === 'cpf' ? <input inputMode="numeric" value={v} onChange={(e) => set(f.key, maskCPFCNPJ(e.target.value))} placeholder={f.type === 'cpf' ? '000.000.000-00' : 'CPF ou CNPJ'} />
      : f.type === 'phone' ? <input inputMode="tel" value={v} onChange={(e) => set(f.key, maskPhone(e.target.value))} placeholder="(00) 00000-0000" />
      : f.type === 'email' ? <input type="email" value={v} onChange={(e) => set(f.key, e.target.value)} />
      : f.type === 'uf' ? <input value={v} maxLength={2} style={{ textTransform: 'uppercase', maxWidth: 90 }} onChange={(e) => set(f.key, e.target.value.toUpperCase())} />
      : <input value={v} maxLength={300} onChange={(e) => set(f.key, e.target.value)} />;
    return <Field key={f.key} label={label} hint={f.hint}>{input}</Field>;
  };
  const group = (g: string, filter?: (f: any) => boolean) => meta.fields.filter((f: any) => f.group === g && (!filter || filter(f))).map(field);
  const showMoney = (f: any) => f.type !== 'money' || (f.key === 'v_venda' && mods.includes('venda')) || (f.key === 'v_aluguel' && mods.includes('locacao')) || (f.key === 'v_arrendamento' && mods.includes('arrendamento'));
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); }; window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);
  return (
    <div className="stack">
      <div className="alert warn small">{meta.aviso}</div>
      {(msg || errors.length > 0) && <div className={`alert ${msg ? 'err' : 'warn'} small`} role={msg ? 'alert' : 'status'}>{msg && <b>{msg}</b>}{errors.length > 0 && <><div>Para gerar o PDF, ainda falta:</div><ul style={{ margin: '.3rem 0 0 1rem' }}>{errors.map((e) => <li key={e}>{e}</li>)}</ul></>}</div>}
      <section className="card stack"><h2>1. {meta.groups.contratante}</h2><div className="grid g2">{group('contratante')}</div></section>
      <section className="card stack"><h2>2. {meta.groups.contratado}</h2><div className="grid g2">{group('contratado')}</div></section>
      <section className="card stack"><h2>3. {meta.groups.imovel}</h2><div className="grid g2">{group('imovel')}</div></section>
      <section className="card stack"><h2>4. Finalidade *</h2>
        <div className="chips">{Object.entries(meta.modalities as Record<string, string>).map(([k, l]) => <label key={k} className={`btn small ${mods.includes(k) ? 'primary' : ''}`} style={{ cursor: 'pointer' }}><input type="checkbox" checked={mods.includes(k)} onChange={(e) => set('modalidades', e.target.checked ? [...mods, k] : mods.filter((x) => x !== k))} style={{ marginRight: 6 }} />{l}</label>)}</div>
        <p className="small muted">A autorização cobre sites e portais imobiliários, redes sociais, WhatsApp, material impresso, fotos, vídeos e visitas de interessados.</p></section>
      <section className="card stack"><h2>5. {meta.groups.condicoes}</h2><div className="grid g2">{group('condicoes', showMoney)}</div></section>
      <section className="card stack"><h2>6. Exclusividade *</h2>
        <div className="chips">{[['nao', 'Sem exclusividade'], ['sim', 'Com exclusividade']].map(([k, l]) => <label key={k} className={`btn small ${d.exclusivo === k ? 'primary' : ''}`} style={{ cursor: 'pointer' }}><input type="radio" name="exclusivo" checked={d.exclusivo === k} onChange={() => set('exclusivo', k)} style={{ marginRight: 6 }} />{l}</label>)}</div>
        {d.exclusivo === 'sim' && <div className="grid g2">{group('exclusividade').map((x: any) => x)}</div>}</section>
      <section className="card stack"><h2>7. {meta.groups.prazo}</h2><div className="grid g2">{group('prazo')}</div></section>
      <section className="card stack"><h2>8. {meta.groups.local}</h2><div className="grid g2">{group('local')}</div></section>
      <section className="card stack"><h2>9. {meta.groups.testemunhas}</h2><div className="grid g2">{group('testemunhas')}</div></section>
      <section className="card stack"><h2>10. {meta.groups.adicionais}</h2>{group('adicionais')}</section>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn" disabled={busy} onClick={() => run(async () => { await save(); })}>Salvar rascunho</button>
        <button className="btn" disabled={busy} onClick={show}>Visualizar contrato</button>
        <a className="btn" href={`/api/ad-auth/${a.id}/draft.pdf`} target="_blank" rel="noreferrer" onClick={async (e) => { if (dirty) { e.preventDefault(); await run(async () => { await save(true); }); window.open(`/api/ad-auth/${a.id}/draft.pdf`, '_blank'); } }}>PDF de conferência</a>
        <button className="btn primary" disabled={busy} onClick={issue}>{busy ? 'Aguarde…' : 'Gerar contrato em PDF'}</button>
      </div>
      <p className="small muted">“Gerar contrato em PDF” salva os dados e emite o documento definitivo. Depois de emitido, ele não pode ser alterado: para corrigir, crie uma nova versão.</p>
      {preview !== null && <Modal title="Prévia do contrato" wide onClose={() => setPreview(null)}><div className="stack">
        {errors.length > 0 && <div className="alert warn small">Ainda falta preencher {errors.length} item(ns) para emitir.</div>}
        <div className="contract-preview" dangerouslySetInnerHTML={{ __html: preview }} />
      </div></Modal>}
    </div>
  );
}

function IssuedBox({ a, file, meta, reload }: { a: any; file: any; meta: any; reload: () => void }) {
  const toast = useToast(); const [link, setLink] = useState<string>(''); const [days, setDays] = useState(7); const [busy, setBusy] = useState(false);
  const url = `/api/ad-auth/${a.id}/files/${file.id}`;
  const pending = ['emitido', 'aguardando_assinatura'].includes(a.status);
  const phone = String(a.data?.c_telefone ?? '').replace(/\D/g, ''); const email = a.data?.c_email ?? '';
  const first = String(a.data?.c_nome ?? '').split(' ')[0];
  const text = (l: string) => `Olá${first ? `, ${first}` : ''}! Segue a autorização de publicidade do imóvel (${a.number}) para assinatura eletrônica pelo gov.br.\n\n1. Baixe o PDF: ${l}\n2. Assine em: ${meta.govbr_url}\n3. Baixe o documento assinado e me envie por aqui.`;
  const sent = async (via: string) => { try { await post(`/api/ad-auth/${a.id}/sent`, { via }); reload(); } catch (e) { toast(errMsg(e)); } };
  const ensureLink = async () => { if (link) return link; const r = await post(`/api/ad-auth/${a.id}/shares`, { days }); setLink(r.url); return r.url as string; };
  const act = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast(errMsg(e)); } finally { setBusy(false); } };
  const wa = () => act(async () => { const l = await ensureLink(); window.open(`https://wa.me/${phone.length >= 10 ? '55' + phone.replace(/^55/, '') : ''}?text=${encodeURIComponent(text(l))}`, '_blank', 'noopener'); await sent('whatsapp'); });
  const mail = () => act(async () => { const l = await ensureLink(); window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Autorização de publicidade ${a.number} para assinatura`)}&body=${encodeURIComponent(text(l))}`; await sent('email'); });
  const copy = () => act(async () => { const l = await ensureLink(); await navigator.clipboard.writeText(text(l)); toast('Mensagem com o link copiada'); await sent('link'); });
  const shareFile = () => act(async () => {
    const blob = await (await fetch(url, { credentials: 'same-origin' })).blob();
    const f = new File([blob], file.filename, { type: 'application/pdf' });
    if ((navigator as any).canShare?.({ files: [f] })) { await navigator.share({ files: [f], title: file.filename, text: `Autorização ${a.number} para assinatura pelo gov.br: ${meta.govbr_url}` }); await sent('compartilhamento'); }
    else { const u = URL.createObjectURL(blob); const el = document.createElement('a'); el.href = u; el.download = file.filename; el.click(); URL.revokeObjectURL(u); toast('Este aparelho não compartilha arquivos: o PDF foi baixado para envio manual.'); }
  });
  return (
    <section className="card stack"><h2>Documento emitido</h2>
      <div className="small" style={{ overflowWrap: 'anywhere' }}>{file.filename} · {(file.size_bytes / 1024).toFixed(0)} KB · emitido em {dateTimeBR(a.issued_at)} · SHA-256 <code style={{ wordBreak: 'break-all' }}>{file.sha256.slice(0, 16)}…</code></div>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <a className="btn" href={`${url}?inline=1`} target="_blank" rel="noreferrer">Visualizar PDF</a>
        <a className="btn" href={url} download={file.filename}>Baixar PDF</a>
        <a className="btn" href={`${url}?inline=1`} target="_blank" rel="noreferrer" title="Abra e use Imprimir do navegador">Imprimir</a>
        <button className="btn" disabled={busy} onClick={shareFile}>Compartilhar arquivo</button>
      </div>
      {pending && <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
        <h3 style={{ margin: 0 }}>Enviar para assinatura</h3>
        <p className="small muted">O cliente assina no serviço oficial do gov.br. O link abaixo permite que ele baixe o PDF (sem login) até expirar; ele não pede senha nem dados do gov.br.</p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="small">Link válido por <select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[3, 7, 15, 30].map((n) => <option key={n} value={n}>{n} dias</option>)}</select></label>
          <button className="btn primary" disabled={busy} onClick={wa}>WhatsApp{phone ? '' : ' (escolher contato)'}</button>
          <button className="btn" disabled={busy} onClick={mail}>E-mail{email ? '' : ' (sem e-mail no cadastro)'}</button>
          <button className="btn" disabled={busy} onClick={copy}>Copiar mensagem com link</button>
          <button className="btn small" disabled={busy} onClick={() => sent('manual')}>Já enviei por outro meio</button>
        </div>
        {link && <div className="small">Link criado: <code style={{ wordBreak: 'break-all' }}>{link}</code></div>}
        <details><summary className="small">Instruções que o cliente recebe</summary><ol className="small"><li>Baixar o documento PDF.</li><li>Acessar o serviço oficial de assinatura eletrônica do gov.br: <a href={meta.govbr_url} target="_blank" rel="noreferrer">{meta.govbr_url}</a></li><li>Realizar a assinatura eletrônica.</li><li>Baixar o documento assinado.</li><li>Encaminhar o documento assinado à imobiliária.</li></ol></details>
        {a.shares.length > 0 && <details><summary className="small">Links enviados ({a.shares.length})</summary><div className="list">{a.shares.map((s: any) => <div className="item small" key={s.id}><span style={{ flex: 1 }}>Criado {dateTimeBR(s.created_at)} · {s.revoked_at ? 'revogado' : new Date(s.expires_at) < new Date() ? 'expirado' : `válido até ${dateTimeBR(s.expires_at)}`} · {s.views} acesso(s)</span>{!s.revoked_at && new Date(s.expires_at) > new Date() && <button className="btn small" onClick={async () => { await del(`/api/ad-auth/${a.id}/shares/${s.id}`); reload(); }}>Revogar</button>}</div>)}</div></details>}
        {a.sent_at && <div className="small muted">Último envio registrado em {dateTimeBR(a.sent_at)}.</div>}
      </div>}
    </section>
  );
}

function SignedBox({ a, meta, reload }: { a: any; meta: any; reload: () => void }) {
  const toast = useToast(); const ref = useRef<HTMLInputElement>(null); const { ask, node } = useConfirm();
  const [file, setFile] = useState<File | null>(null); const [preview, setPreview] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const signed = a.files.filter((f: any) => f.kind === 'assinado');
  const pick = (f?: File) => {
    setErr(''); if (preview) URL.revokeObjectURL(preview);
    if (!f) { setFile(null); setPreview(''); return; }
    if (f.type && f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) { setErr('Selecione um arquivo PDF.'); return; }
    if (f.size > meta.max_signed_mb * 1024 * 1024) { setErr(`Arquivo maior que ${meta.max_signed_mb} MB.`); return; }
    setFile(f); setPreview(URL.createObjectURL(f));
  };
  const send = async () => { if (!file) return; setBusy(true); setErr(''); try { const r = await upload(`/api/ad-auth/${a.id}/signed`, file, { category: 'documento' }); toast(r.has_signature_field ? 'Anexado. O PDF traz assinatura digital embutida — confira no validador oficial.' : 'Anexado. Assinatura pendente de verificação.'); pick(undefined); if (ref.current) ref.current.value = ''; reload(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); } };
  const checked = async (f: any) => { if (await ask(`Você conferiu “${f.filename}” no validador oficial (${meta.validate_url}) e o resultado foi de assinatura válida? Isto fica registrado em seu nome.`, 'Sim, conferi')) { try { await post(`/api/ad-auth/${a.id}/files/${f.id}/checked`, { confirm: true }); reload(); } catch (e) { toast(errMsg(e)); } } };
  return (
    <section className="card stack"><h2>Contrato assinado</h2>
      {signed.length === 0 ? <p className="small muted">Quando o cliente devolver o PDF assinado pelo gov.br, anexe aqui. Ele fica na pasta do cliente, ligado a este imóvel.</p>
        : <div className="list">{signed.map((f: any) => (
          <div className="item" key={f.id} style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 220, overflowWrap: 'anywhere' }}><b>{f.filename}</b>
              <div className="small muted">Recebido em {dateTimeBR(f.created_at)} por {f.uploaded_by_name} · {(f.size_bytes / 1024).toFixed(0)} KB</div>
              <div className="small">{f.check_status === 'conferida_manual'
                ? <span className="chip ok">Conferida manualmente por {f.checked_by_name} em {dateBR(f.checked_at)}</span>
                : <span className="chip warn">Recebido — assinatura pendente de verificação</span>}
                {' '}{f.has_signature_field ? <span className="muted">O arquivo traz assinatura digital embutida (o sistema não valida).</span> : <span className="muted">Não encontramos assinatura digital embutida no arquivo.</span>}</div>
            </div>
            <div className="row small" style={{ flexWrap: 'wrap' }}>
              <a className="btn small" href={`/api/ad-auth/${a.id}/files/${f.id}?inline=1`} target="_blank" rel="noreferrer">Visualizar</a>
              <a className="btn small" href={`/api/ad-auth/${a.id}/files/${f.id}`} download={f.filename}>Baixar</a>
              {f.check_status !== 'conferida_manual' && <><a className="btn small" href={meta.validate_url} target="_blank" rel="noreferrer">Validador oficial (ITI)</a><button className="btn small" onClick={() => checked(f)}>Registrar que conferi</button></>}
            </div>
          </div>))}</div>}
      {a.status !== 'cancelado' && <div className="stack" style={{ borderTop: signed.length ? '1px solid var(--line)' : undefined, paddingTop: signed.length ? 12 : 0 }}>
        <input ref={ref} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn primary" onClick={() => ref.current?.click()}>{signed.length ? 'Anexar outro PDF assinado' : 'Anexar contrato assinado'}</button>
          {file && <><span className="small">{file.name} ({(file.size / 1024).toFixed(0)} KB)</span><a className="btn small" href={preview} target="_blank" rel="noreferrer">Visualizar antes</a><button className="btn small primary" disabled={busy} onClick={send}>{busy ? 'Enviando…' : 'Confirmar anexo'}</button><button className="btn small" onClick={() => pick(undefined)}>Desistir</button></>}
        </div>
        <p className="small muted">Somente PDF, até {meta.max_signed_mb} MB. Cada arquivo anexado é guardado; nenhum substitui o anterior. Anexar não valida a assinatura: confira no validador oficial do ITI.</p>
        {err && <div className="alert err small" role="alert">{err}</div>}
      </div>}
      {node}
    </section>
  );
}
