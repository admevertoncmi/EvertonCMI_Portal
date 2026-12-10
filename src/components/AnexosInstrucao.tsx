"use client"

// Anexos das instruções internas: o seletor (fotos/arquivos + gravar áudio) usado ao delegar
// ou pedir ajuste, e a lista que mostra os anexos onde a instrução aparece.
// Formato gravado: src/lib/anexos-instrucao.ts

import { useEffect, useRef, useState } from 'react'
import { Paperclip, Mic, Square, X, Loader2, FileText, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase-browser'
import { prepararFoto } from '@/lib/preparar-imagem'
import { BUCKET_INSTRUCOES, tipoDoArquivo, type AnexoInstrucao } from '@/lib/anexos-instrucao'

const LIMITE = 100 * 1024 * 1024
const nomeSeguro = (n: string) => (n || 'arquivo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').slice(-80) || 'arquivo'
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

async function enviar(blob: Blob, nome: string, type: string): Promise<string> {
  const storage = createClient().storage.from(BUCKET_INSTRUCOES)
  const caminho = `${crypto.randomUUID()}/${nomeSeguro(nome)}`
  const arquivo = new Blob([blob], { type: type || 'application/octet-stream' })
  const { error } = await storage.upload(caminho, arquivo, { cacheControl: '3600', upsert: false, contentType: arquivo.type })
  if (error) throw error
  return storage.getPublicUrl(caminho).data.publicUrl
}

/** Botões "Anexar" e "Gravar áudio" + lista do que já foi anexado (com remover). */
export function AnexadorInstrucao({ anexos, onChange, onOcupado, dark = false }: {
  anexos: AnexoInstrucao[]
  onChange: (a: AnexoInstrucao[]) => void
  onOcupado?: (ocupado: boolean) => void
  dark?: boolean
}) {
  const [enviando, setEnviando] = useState(0)
  const [gravando, setGravando] = useState<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; t: ReturnType<typeof setInterval> | undefined; segs: number; descartar: boolean } | null>(null)
  // Sempre a lista mais recente (os envios terminam fora de ordem)
  const atuais = useRef(anexos)
  atuais.current = anexos

  const avisar = useRef(onOcupado)
  avisar.current = onOcupado
  useEffect(() => { avisar.current?.(enviando > 0 || gravando !== null) }, [enviando, gravando])
  // Ao fechar a janela no meio de um envio/gravação, não deixa o botão de salvar travado
  useEffect(() => () => {
    avisar.current?.(false)
    if (rec.current) { clearInterval(rec.current.t); rec.current.descartar = true; rec.current.stream.getTracks().forEach(t => t.stop()) }
  }, [])

  const adicionar = async (gerar: () => Promise<AnexoInstrucao>) => {
    setEnviando(n => n + 1)
    try {
      const a = await gerar()
      onChange([...atuais.current, a])
    } catch (err) {
      toast.error('Não foi possível enviar o anexo. ' + ((err as Error)?.message || ''))
    } finally {
      setEnviando(n => n - 1)
    }
  }

  const escolher = (files: FileList | null) => {
    Array.from(files || []).forEach(f => {
      if (f.size > LIMITE) { toast.error(`"${f.name}" passa de 100 MB. Mande pelo Drive e cole o link na instrução.`); return }
      const tipo = tipoDoArquivo(f)
      adicionar(async () => {
        if (tipo === 'foto') {
          const foto = await prepararFoto(f, 2048) // iPhone/HEIC: sai em JPEG que abre em qualquer navegador
          const nome = f.name.replace(/\.[^.]+$/, '') + '.' + foto.ext
          return { tipo, nome, url: await enviar(foto.blob, nome, foto.type) }
        }
        return { tipo, nome: f.name, url: await enviar(f, f.name, f.type) }
      })
    })
    if (fileRef.current) fileRef.current.value = ''
  }

  const gravar = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(m => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(m))
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      const r = { mr, stream, chunks: [] as Blob[], t: undefined as ReturnType<typeof setInterval> | undefined, segs: 0, descartar: false }
      mr.ondataavailable = (e) => { if (e.data.size) r.chunks.push(e.data) }
      mr.onstop = () => {
        stream.getTracks().forEach(t => t.stop())
        if (r.descartar || !r.chunks.length) return
        const type = (mr.mimeType || 'audio/webm').split(';')[0]
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'
        const blob = new Blob(r.chunks, { type })
        const nome = `audio-${mmss(Math.max(1, r.segs)).replace(':', 'm')}s.${ext}`
        adicionar(async () => ({ tipo: 'audio', nome, url: await enviar(blob, nome, type) }))
      }
      r.t = setInterval(() => { r.segs++; setGravando(r.segs) }, 1000)
      rec.current = r
      mr.start()
      setGravando(0)
    } catch {
      toast.error('Não conseguimos acessar o microfone. Verifique a permissão do navegador.')
    }
  }
  const parar = (descartar: boolean) => {
    const r = rec.current
    if (!r) return
    r.descartar = descartar
    clearInterval(r.t)
    r.mr.stop()
    rec.current = null
    setGravando(null)
  }

  const btn = `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-50 ${dark ? 'border-zinc-800 text-zinc-300 hover:bg-zinc-800' : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100'}`

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input ref={fileRef} type="file" multiple className="hidden" onChange={e => escolher(e.target.files)} />
        <button type="button" className={btn} onClick={() => fileRef.current?.click()} disabled={gravando !== null}>
          <Paperclip size={14} /> Foto ou arquivo
        </button>
        {gravando === null ? (
          <button type="button" className={btn} onClick={gravar}><Mic size={14} /> Gravar áudio</button>
        ) : (
          <span className="inline-flex items-center gap-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-red-500"><span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" /> Gravando {mmss(gravando)}</span>
            <button type="button" className={btn} onClick={() => parar(false)}><Square size={12} /> Parar</button>
            <button type="button" className={btn} onClick={() => parar(true)} aria-label="Descartar gravação"><Trash2 size={13} /></button>
          </span>
        )}
        {enviando > 0 && <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500"><Loader2 size={13} className="animate-spin" /> Enviando...</span>}
      </div>
      {anexos.length > 0 && <ListaAnexos anexos={anexos} dark={dark} onRemover={i => onChange(anexos.filter((_, j) => j !== i))} />}
    </div>
  )
}

/**
 * Mostra os anexos (miniatura da foto, player do áudio, botão do arquivo).
 * Feita só com <span> para poder ficar dentro de <p> sem quebrar o HTML.
 */
export function ListaAnexos({ anexos, dark, onRemover }: { anexos: AnexoInstrucao[]; dark?: boolean; onRemover?: (i: number) => void }) {
  if (!anexos.length) return null
  // dark não informado: segue o tema da página pelas classes dark: (telas da equipe)
  const caixa = dark === undefined ? 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900' : dark ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'
  const textoArq = dark === undefined ? 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-200 dark:hover:bg-zinc-800' : dark ? 'text-zinc-200 hover:bg-zinc-800' : 'text-zinc-700 hover:bg-zinc-50'
  const remover = (i: number) => onRemover && (
    <button type="button" onClick={() => onRemover(i)} aria-label="Remover anexo" title="Remover anexo"
      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-zinc-900 text-white inline-flex items-center justify-center shadow"><X size={11} /></button>
  )
  return (
    <span className="flex flex-wrap items-start gap-2 mt-2 whitespace-normal">
      {anexos.map((a, i) => a.tipo === 'foto' ? (
        <span key={i} className="relative inline-block">
          <a href={a.url} target="_blank" rel="noopener noreferrer" title={a.nome} className={`block w-16 h-16 rounded-lg overflow-hidden border ${caixa}`}>
            <img src={a.url} alt={a.nome} loading="lazy" className="w-full h-full object-cover" />
          </a>
          {remover(i)}
        </span>
      ) : a.tipo === 'audio' ? (
        <span key={i} className={`relative inline-flex items-center gap-2 pl-2 pr-1 py-1 rounded-xl border ${caixa}`}>
          <Mic size={14} className="text-zinc-400 shrink-0" />
          <audio controls preload="metadata" src={a.url} className="h-8 max-w-[230px]" />
          {remover(i)}
        </span>
      ) : (
        <span key={i} className="relative inline-block">
          <a href={a.url} target="_blank" rel="noopener noreferrer" title={a.nome}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium max-w-[220px] ${caixa} ${textoArq}`}>
            <FileText size={14} className="shrink-0 text-zinc-400" /><span className="truncate">{a.nome}</span>
          </a>
          {remover(i)}
        </span>
      ))}
    </span>
  )
}
