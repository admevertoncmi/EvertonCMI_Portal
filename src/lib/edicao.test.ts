import { expect, it } from 'vitest'
import { colunaEdicao, moverEdicao } from './edicao'

it.each([
  ['organizado', 'organizado'], ['em_edicao', 'em_edicao'], ['ajustes', 'em_edicao'],
  ['revisao', 'revisao'], ['pendente', 'pendente'], ['post_aprovado', 'aprovado'],
  ['aprovado', 'aprovado'], ['concluido', 'concluido'],
])('preserva %s ao pausar e retomar', (status, coluna) => {
  const m = { status, tags: ['Urgente'], link_drive: 'link' }
  expect(colunaEdicao(m)).toBe(coluna)
  const pausado = { ...m, ...moverEdicao(m, 'stand_by') }
  expect(pausado.status).toBe(status)
  expect(colunaEdicao(pausado)).toBe('stand_by')
  expect({ ...pausado, ...moverEdicao(pausado, coluna) }).toEqual(m)
})

it('remove a pausa ao avançar e preserva outras tags', () => {
  const m = { status: 'em_edicao', tags: ['Urgente'] }
  expect(moverEdicao({ ...m, ...moverEdicao(m, 'stand_by') }, 'revisao'))
    .toEqual({ status: 'revisao', tags: m.tags })
})

it('exclui roteiros antigos sem produção', () => {
  expect(colunaEdicao({ status: 'aprovado' })).toBeNull()
})
