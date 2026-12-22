import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
import { descontoPct, escolherDestaques, normalizarInstagram, normalizarWhatsapp, precoAntigo, precoDe, seloDe, textoSobre, type ProdutoVitrine } from './vitrine'

const p = (o: Partial<ProdutoVitrine>): ProdutoVitrine => ({ id: 'x', name: 'Legging', sku: 'L', unit_price: 100, ...o })

describe('vitrine da loja', () => {
  it('preço riscado só quando é promoção de verdade', () => {
    expect(precoAntigo(p({ unit_price: 1, sale_price: 160 }))).toBeNull() // caso do print: R$ 160 com R$ 1 riscado
    expect(precoAntigo(p({ unit_price: 1, sale_price: 1 }))).toBeNull()
    expect(precoAntigo(p({ unit_price: 200, sale_price: 150 }))).toBe(200)
    expect(descontoPct(p({ unit_price: 200, sale_price: 150 }))).toBe(25)
    expect(precoDe(p({ unit_price: 90, sale_price: null }))).toBe(90)
  })
  it('selos só com dado real', () => {
    expect(seloDe(p({ quantity: 0 }))?.texto).toBe('Esgotado')
    expect(seloDe(p({ quantity: 1 }))?.texto).toBe('Última unidade')
    expect(seloDe(p({ quantity: 3 }))?.texto).toBe('Últimas 3')
    expect(seloDe(p({ quantity: 9, unit_price: 100, sale_price: 80 }))?.texto).toBe('-20%')
    expect(seloDe(p({ quantity: 9 }))).toBeNull()
  })
  it('texto legível sobre a cor da marca', () => {
    expect(textoSobre('#111827')).toBe('#FFFFFF')
    expect(textoSobre('#FDE047')).toBe('#111827')
    expect(textoSobre('#E0452B')).toBe('#FFFFFF')
  })
  it('WhatsApp e Instagram digitados de qualquer jeito', () => {
    expect(normalizarWhatsapp('(61) 99999-8888')).toBe('5561999998888')
    expect(normalizarWhatsapp('+55 61 99999-8888')).toBe('5561999998888')
    expect(normalizarWhatsapp('123')).toBeNull()
    expect(normalizarInstagram('@leve.fit')).toBe('leve.fit')
    expect(normalizarInstagram('https://www.instagram.com/levefit/')).toBe('levefit')
    expect(normalizarInstagram('nome com espaço')).toBeNull()
  })
  it('topo: destaques do lojista (até 6) ou novidades com foto e estoque', () => {
    const lista = Array.from({ length: 8 }, (_, i) => p({ id: String(i), destaque: true }))
    expect(escolherDestaques(lista).itens).toHaveLength(6)
    const sem = [p({ image_url: 'a.jpg', quantity: 2 }), p({ id: 'b' }), p({ id: 'c', image_url: 'c.jpg', quantity: 0 })]
    expect(escolherDestaques(sem)).toEqual({ itens: [sem[0]], rotulo: 'Novidade' })
  })
})

describe('dados da empresa', () => {
  it('WhatsApp e documento para mostrar', async () => {
    const { formatarWhatsapp, rotuloDocumento } = await import('./vitrine')
    expect(formatarWhatsapp('5561999998888')).toBe('(61) 99999-8888')
    expect(rotuloDocumento('00.000.000/0001-00')).toBe('CNPJ 00.000.000/0001-00')
    expect(rotuloDocumento('CNPJ 1')).toBe('CNPJ 1')
  })
})

describe('abas de categoria da loja', () => {
  it('ordem do lojista, só com produto publicado, e as antigas no fim', async () => {
    const { abasDaLoja } = await import('./vitrine')
    const prods = [p({ category: 'Leggings' }), p({ category: 'shorts ' }), p({ category: 'Bonés' }), p({ category: null })]
    expect(abasDaLoja(['Shorts', 'Calças', 'Leggings'], prods)).toEqual(['shorts', 'Leggings', 'Bonés'])
    expect(abasDaLoja(null, prods)).toEqual(['Leggings', 'shorts', 'Bonés'])
  })
})

describe('fotos e opções do produto', () => {
  it('galeria, rótulo da escolha e chave da sacola', async () => {
    const v = await import('./vitrine')
    const prod = p({ image_url: 'a.jpg', site_fotos: ['b.jpg', 'a.jpg', 'c.jpg', 'd.jpg'], opcoes: [{ nome: 'Tamanho', valores: ['P', 'M'] }, { nome: 'Cor', valores: ['Preto'] }, { nome: '', valores: [] }] })
    expect(v.fotosDo(prod)).toEqual(['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'])
    expect(v.gruposDe(prod)).toHaveLength(2)
    expect(v.rotuloEscolha(prod, { Cor: 'Preto', Tamanho: 'M' })).toBe('M · Preto')
    expect(v.escolhaCompleta(prod, { Tamanho: 'M' })).toBe(false)
    expect(v.escolhaCompleta(prod, { Tamanho: 'M', Cor: 'Preto' })).toBe(true)
    expect(v.chaveItem('x', { Cor: 'Preto', Tamanho: 'M' })).toBe(v.chaveItem('x', { Tamanho: 'M', Cor: 'Preto' }))
    expect(v.valoresDoTexto('P, M ,G, M,, GG')).toEqual(['P', 'M', 'G', 'GG'])
  })
})

describe('ficha técnica', () => {
  it('texto do lojista vira tabela e volta igual', async () => {
    const v = await import('./vitrine')
    const f = v.fichaDoTexto('Altura: 30 cm\nsem dois pontos\nPeso:450 g\n: vazio\nHora: 10:30')
    expect(f).toEqual([{ nome: 'Altura', valor: '30 cm' }, { nome: 'Peso', valor: '450 g' }, { nome: 'Hora', valor: '10:30' }])
    expect(v.fichaParaTexto(f)).toBe('Altura: 30 cm\nPeso: 450 g\nHora: 10:30')
  })
})
