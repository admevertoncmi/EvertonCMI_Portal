// Anexos das instruções internas (fotos, arquivos e áudios).
//
// Ficam gravados no próprio texto da instrução (materiais.feedback_admin), um por linha:
//   [ANEXO:foto|nome%20do%20arquivo.jpg|https://.../instrucoes-anexos/uuid.jpg]
// Assim viajam junto com a entrada certa (data, papel [EDITOR]/[DESIGNER]) sem coluna nova,
// e qualquer tela que mostra a instrução consegue separar o texto dos anexos.

export const BUCKET_INSTRUCOES = 'instrucoes-anexos'

export type TipoAnexo = 'foto' | 'audio' | 'arquivo'
export type AnexoInstrucao = { tipo: TipoAnexo; nome: string; url: string }

const RE_ANEXO = /\[ANEXO:(foto|audio|arquivo)\|([^|\]]*)\|([^\]\s]+)\]/g

export function marcaAnexo(a: AnexoInstrucao): string {
  return `[ANEXO:${a.tipo}|${encodeURIComponent(a.nome)}|${a.url}]`
}

/** Texto da instrução + marcas dos anexos (uma por linha, no fim). */
export function textoComAnexos(texto: string, anexos: AnexoInstrucao[]): string {
  const t = texto.trim()
  if (!anexos.length) return t
  return [t, ...anexos.map(marcaAnexo)].filter(Boolean).join('\n')
}

/** Separa o texto dos anexos. O texto volta sem as marcas. */
export function separarAnexos(texto?: string | null): { texto: string; anexos: AnexoInstrucao[] } {
  if (!texto) return { texto: '', anexos: [] }
  const anexos: AnexoInstrucao[] = []
  for (const m of Array.from(texto.matchAll(RE_ANEXO))) {
    let nome = m[2]
    try { nome = decodeURIComponent(m[2]) } catch { /* nome com % solto: usa como veio */ }
    anexos.push({ tipo: m[1] as TipoAnexo, nome, url: m[3] })
  }
  return { texto: texto.replace(RE_ANEXO, '').replace(/\n{3,}/g, '\n\n').trim(), anexos }
}

export function tipoDoArquivo(f: { type?: string; name?: string }): TipoAnexo {
  const t = String(f.type || '').toLowerCase()
  const ext = String(f.name || '').split('.').pop()?.toLowerCase() || ''
  if (t) return t.startsWith('image/') ? 'foto' : t.startsWith('audio/') ? 'audio' : 'arquivo'
  // Sem tipo (acontece no iPhone): decide pela extensão
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif'].includes(ext)) return 'foto'
  if (['mp3', 'm4a', 'ogg', 'wav', 'aac', 'opus'].includes(ext)) return 'audio'
  return 'arquivo'
}
