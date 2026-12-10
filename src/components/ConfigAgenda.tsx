'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { KeyRound, Loader2, Save, Trash2, CheckCircle2, ExternalLink } from 'lucide-react'
import { lerConfigAgenda, salvarConfigAgenda, removerConfigAgenda, eventosAgenda } from '@/actions/agenda'
import { AgendaSemanal } from '@/components/AgendaSemanal'

// Configurações › Agenda do Google: colar a chave de API e o ID da agenda (só leitura, agenda pública)
export function ConfigAgenda({ theme = 'light' }: { theme?: 'light' | 'dark' }) {
  const [carregando, setCarregando] = useState(true)
  const [temChave, setTemChave] = useState(false)
  const [chaveMascarada, setChaveMascarada] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [agendas, setAgendas] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [versao, setVersao] = useState(0) // recarrega a prévia depois de salvar

  useEffect(() => {
    lerConfigAgenda()
      .then(c => { setTemChave(c.temChave); setChaveMascarada(c.chaveMascarada); setAgendas(c.agendas.join('\n')) })
      .catch(() => toast.error('Não foi possível ler a configuração da agenda'))
      .finally(() => setCarregando(false))
  }, [])

  const salvar = async () => {
    setSalvando(true)
    try {
      const c = await salvarConfigAgenda({ apiKey, agendas: agendas.split(/[\n,;]+/) })
      setTemChave(true); setChaveMascarada(c.chaveMascarada); setApiKey(''); setAgendas(c.agendas.join('\n'))
      // Testa na hora para avisar se algo está errado
      const agora = new Date()
      const r = await eventosAgenda(new Date(agora.getTime() - 7 * 864e5).toISOString(), new Date(agora.getTime() + 14 * 864e5).toISOString())
      if (r.ok && r.avisos.length === 0) toast.success('Agenda ligada! Os compromissos já aparecem no Início.')
      else if (r.ok) toast.warning(`Salvo, mas algumas agendas não foram lidas: ${r.avisos.join(' · ')}`)
      else toast.error(`Salvo, mas o Google recusou: ${r.mensagem || 'confira a chave e o ID'}`)
      setVersao(v => v + 1)
    } catch (e: any) {
      toast.error(e?.message || 'Não foi possível salvar')
    } finally {
      setSalvando(false)
    }
  }

  const remover = async () => {
    if (!confirm('Desligar a agenda do Google? A chave salva será apagada.')) return
    try {
      await removerConfigAgenda()
      setTemChave(false); setChaveMascarada(''); setApiKey(''); setAgendas('')
      setVersao(v => v + 1)
      toast.success('Agenda desligada')
    } catch (e: any) { toast.error(e?.message || 'Não foi possível remover') }
  }

  const card = `border rounded-2xl p-5 ${theme === 'dark' ? 'bg-zinc-900 border-zinc-700' : 'bg-white border-zinc-200'}`
  const input = `w-full px-3 py-2.5 border rounded-[10px] outline-none text-sm focus:border-brand transition-colors ${theme === 'dark' ? 'bg-zinc-900 border-zinc-700' : 'bg-white border-zinc-200'}`
  const label = 'block text-[13px] font-medium text-zinc-600 dark:text-zinc-300 mb-1.5'

  if (carregando) return <div className="flex items-center gap-2 text-[13px] text-zinc-500 py-8"><Loader2 size={16} className="animate-spin" /> Carregando…</div>

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-4 items-start">
        <div className={card}>
          <div className="flex items-center gap-2 mb-4">
            <h3 className="text-[15px] font-semibold">Ligação com o Google Agenda</h3>
            {temChave && <span className="inline-flex items-center gap-1 text-[11.5px] font-medium px-2 py-0.5 rounded-md bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400"><CheckCircle2 size={12} /> Ligada</span>}
          </div>
          <div className="space-y-4">
            <div>
              <label className={label}>Chave de API do Google</label>
              <div className="relative">
                <KeyRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input type="password" autoComplete="off" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder={temChave ? `Salva: ${chaveMascarada} (deixe vazio para manter)` : 'Cole aqui a chave (começa com AIza...)'} className={`${input} pl-9 font-mono`} />
              </div>
            </div>
            <div>
              <label className={label}>ID da agenda</label>
              <textarea rows={3} value={agendas} onChange={e => setAgendas(e.target.value)} placeholder={'exemplo@gmail.com\nou abc123...@group.calendar.google.com'} className={`${input} font-mono resize-y`} />
              <p className="text-xs text-zinc-500 mt-1.5">Uma agenda por linha. Cada uma ganha uma cor na agenda do Início.</p>
            </div>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button type="button" onClick={salvar} disabled={salvando || (!apiKey.trim() && !temChave) || !agendas.trim()} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-brand-ink text-white text-[13px] font-medium hover:opacity-90 disabled:opacity-50 transition-all">
                {salvando ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Salvar e testar
              </button>
              {temChave && <button type="button" onClick={remover} className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] border text-[13px] font-medium text-red-600 ${theme === 'dark' ? 'border-zinc-700 hover:bg-red-900/20' : 'border-zinc-200 hover:bg-red-50'}`}><Trash2 size={15} /> Desligar</button>}
            </div>
          </div>
        </div>

        <div className={card}>
          <h3 className="text-[15px] font-semibold mb-3">Como conseguir a chave e o ID</h3>
          <ol className="list-decimal pl-5 space-y-2 text-[13px] text-zinc-600 dark:text-zinc-300">
            <li>No <a className="text-brand underline underline-offset-2 inline-flex items-center gap-0.5" href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noopener noreferrer">Google Cloud <ExternalLink size={11} /></a>, ative a <b>Google Calendar API</b>.</li>
            <li>Em <b>APIs e serviços › Credenciais</b>, crie uma <b>chave de API</b> e, nas restrições, deixe só a Google Calendar API.</li>
            <li>No Google Agenda, abra <b>Configurações da agenda › Permissões de acesso</b> e marque <b>Disponibilizar publicamente</b> (ver todos os detalhes).</li>
            <li>Na mesma tela, em <b>Integrar agenda</b>, copie o <b>ID da agenda</b>.</li>
          </ol>
          <p className="text-xs text-zinc-500 mt-3">O painel só lê os compromissos. Nada é criado ou alterado no Google.</p>
        </div>
      </div>

      {temChave && <AgendaSemanal key={versao} theme={theme} />}
    </div>
  )
}
