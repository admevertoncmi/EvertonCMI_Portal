import { prontoParaPostar } from './status-material'

type Item = Parameters<typeof prontoParaPostar>[0] & { status: string; tags?: string[] | null }
const pausa = '_edicao_stand_by'

function etapa(m: Item) {
  if (prontoParaPostar(m)) return 'aprovado'
  if (m.status === 'ajustes') return 'em_edicao'
  return ['organizado', 'em_edicao', 'revisao', 'pendente', 'concluido'].includes(m.status) ? m.status : null
}

export function colunaEdicao(m: Item) {
  const origem = etapa(m)
  return origem && m.tags?.includes(pausa) ? 'stand_by' : origem
}

export function moverEdicao(m: Item, destino: string): { tags?: string[]; status?: string } {
  const tags = (m.tags ?? []).filter(t => t !== pausa)
  if (destino === 'stand_by') return { tags: [...tags, pausa] }
  if (destino === etapa(m)) return { tags }
  const status = destino === 'aprovado' && !prontoParaPostar({ ...m, status: 'aprovado' })
    ? 'post_aprovado' : destino
  return m.tags?.includes(pausa) ? { tags, status } : { status }
}
