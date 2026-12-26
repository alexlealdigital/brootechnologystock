import { describe, expect, it } from 'vitest'
import {
  NOME_HOMOLOGACAO, agoraBrasilia, cfopVenda, cnpjValido, cpfValido, empresaParaFocus, lerEmpresaFocus, lerNota, limparEmpresa,
  mensagemFocus, montarNfe, montarNfse, pagamento, palavrasDaBusca, rankearNcm, repartirFrete,
} from '../../../netlify/lib/fiscal.mjs'

const EMPRESA = {
  cnpj: '11222333000181', razao_social: 'Loja da Bruna LTDA', regime: 4, uf: 'DF', codigo_municipio: '5300108',
  codigo_servico: '010101', descricao_servico: 'Criação de artes', inscricao_estadual: '0712345600112',
}
const PEDIDO = {
  id: '6f1c2d3e-0000-4000-8000-000000000001', total: 116.5, frete: 16.5, forma_pagamento: 'pix',
  itens: [
    { id: 'aaaaaaaa-0000-4000-8000-000000000001', nome: 'Caneca · Azul', qtd: 2, preco: 30, opcoes: 'Azul' },
    { id: 'bbbbbbbb-0000-4000-8000-000000000002', nome: 'Camiseta', qtd: 1, preco: 40 },
  ],
}
const PRODUTOS = {
  'aaaaaaaa-0000-4000-8000-000000000001': { ncm: '69120000', origem: 0 },
  'bbbbbbbb-0000-4000-8000-000000000002': { ncm: '61091000', origem: 0 },
}
const DEST = { nome: 'Bruna Sousa', doc: '529.982.247-25', email: 'bruna@exemplo.com', cep: '71910-720', rua: 'Rua 10', numero: '5', bairro: 'Águas Claras', cidade: 'Brasília', uf: 'DF' }

describe('nota fiscal: documentos', () => {
  it('confere CPF e CNPJ pelos dígitos verificadores', () => {
    expect(cpfValido('529.982.247-25')).toBe(true)
    expect(cpfValido('529.982.247-26')).toBe(false)
    expect(cpfValido('111.111.111-11')).toBe(false)
    expect(cnpjValido('11.222.333/0001-81')).toBe(true)
    expect(cnpjValido('11.222.333/0001-82')).toBe(false)
  })

  it('recusa empresa fora do Simples (a nota sai com os códigos do Simples)', () => {
    const base = { cnpj: '11222333000181', razao_social: 'Loja', cep: '71910720', logradouro: 'Rua 10', numero: '5', bairro: 'Centro', municipio: 'Brasília', uf: 'DF', nfe: true, inscricao_estadual: '0712345600112' }
    expect(limparEmpresa({ ...base, regime: 3 }).erro).toBe('regime')
    expect(limparEmpresa({ ...base, regime: 4 }).erro).toBeUndefined()
  })

  it('limpa o cadastro e pede a inscrição estadual para NF-e e o código do serviço para NFS-e', () => {
    const base = { cnpj: '11.222.333/0001-81', razao_social: 'Loja da Bruna', cep: '71910-720', logradouro: 'Rua 10', numero: '5', bairro: 'Centro', municipio: 'Brasília', uf: 'df', codigo_municipio: '5300108' }
    expect(limparEmpresa({ ...base, nfe: true }).erro).toBe('inscricao_estadual')
    expect(limparEmpresa({ ...base, nfse: true }).erro).toBe('servico')
    expect(limparEmpresa({ ...base }).erro).toBe('tipos')
    const ok = limparEmpresa({ ...base, nfe: true, inscricao_estadual: '07.123.456/001-12', regime: '1' })
    expect(ok.erro).toBeUndefined()
    expect(ok.dados).toMatchObject({ cnpj: '11222333000181', uf: 'DF', inscricao_estadual: '0712345600112', regime: 1, cep: '71910720' })
  })

  it('manda o certificado para a Focus só quando veio um novo', () => {
    const d = limparEmpresa({ cnpj: '11222333000181', razao_social: 'Loja', cep: '71910720', logradouro: 'Rua 10', numero: '5', bairro: 'Centro', municipio: 'Brasília', uf: 'DF', nfe: true, inscricao_estadual: '0712345600112' }).dados!
    expect(empresaParaFocus(d)).not.toHaveProperty('arquivo_certificado_base64')
    expect(empresaParaFocus(d, { certificado: 'QUJD', senha: 's' })).toMatchObject({ arquivo_certificado_base64: 'QUJD', senha_certificado: 's', habilita_nfe: true, regime_tributario: 4 })
    expect(lerEmpresaFocus({ id: 9, token_homologacao: 'h', token_producao: 'p', certificado_valido_ate: '2027-05-01' }))
      .toEqual({ id: 9, token_homologacao: 'h', token_producao: 'p', certificado_validade: '2027-05-01' })
  })
})

describe('nota fiscal: NF-e da venda', () => {
  it('escolhe o CFOP pelo estado e pelo tipo de cliente', () => {
    expect(cfopVenda('DF', 'DF', false)).toBe('5102')
    expect(cfopVenda('DF', 'SP', false)).toBe('6108')
    expect(cfopVenda('DF', 'SP', true)).toBe('6102')
  })

  it('reparte o frete pelos itens sem perder centavos', () => {
    const f = repartirFrete([60, 40], 16.5)
    expect(f).toEqual([9.9, 6.6])
    expect(repartirFrete([10, 10, 10], 10).reduce((a, b) => a + b, 0)).toBeCloseTo(10, 5)
    expect(repartirFrete([10], 0)).toEqual([0])
  })

  it('usa o horário de Brasília', () => {
    expect(agoraBrasilia(new Date('2026-12-26T18:40:00Z'))).toBe('2026-12-26T15:40:00-03:00')
  })

  it('monta a nota com itens, frete, pagamento e nome de teste em homologação', () => {
    const n = montarNfe({ empresa: EMPRESA, pedido: PEDIDO, produtos: PRODUTOS, dest: DEST, ambiente: 'homologacao', agora: new Date('2026-12-26T18:40:00Z') })
    expect(n).toMatchObject({
      cnpj_emitente: '11222333000181', nome_destinatario: NOME_HOMOLOGACAO, cpf_destinatario: '52998224725',
      local_destino: 1, modalidade_frete: 0, valor_frete: 16.5, valor_produtos: 100, valor_total: 116.5, uf_destinatario: 'DF', cep_destinatario: '71910720',
    })
    expect(n.items).toHaveLength(2)
    expect(n.items[0]).toMatchObject({ numero_item: 1, descricao: 'Caneca · Azul', cfop: '5102', codigo_ncm: '69120000', quantidade_comercial: 2, valor_bruto: 60, valor_frete: 9.9, icms_situacao_tributaria: '102' })
    expect(n.items[1]).toMatchObject({ valor_frete: 6.6, codigo_ncm: '61091000' })
    expect(n.formas_pagamento[0]).toEqual({ indicador_pagamento: 0, forma_pagamento: '17', valor_pagamento: 116.5, tipo_integracao: 2 })
  })

  it('em produção usa o nome do cliente; sem frete, modalidade 9', () => {
    const n = montarNfe({ empresa: EMPRESA, pedido: { ...PEDIDO, frete: 0, total: 100 }, produtos: PRODUTOS, dest: { ...DEST, uf: 'SP', doc: '11.222.333/0001-81' }, ambiente: 'producao' })
    expect(n).toMatchObject({ nome_destinatario: 'Bruna Sousa', cnpj_destinatario: '11222333000181', modalidade_frete: 9, local_destino: 2, valor_total: 100 })
    expect(n).not.toHaveProperty('valor_frete')
    expect(n.items[0]).toMatchObject({ cfop: '6102' })
  })
})

describe('nota fiscal: pagamento', () => {
  it('cartão e Pix levam o tipo de integração; dinheiro e boleto não', () => {
    expect(pagamento('credito', 10)).toMatchObject({ forma_pagamento: '03', tipo_integracao: 2 })
    expect(pagamento('debito', 10)).toMatchObject({ forma_pagamento: '04', tipo_integracao: 2 })
    expect(pagamento('dinheiro', 10)).toEqual({ indicador_pagamento: 0, forma_pagamento: '01', valor_pagamento: 10 })
    expect(pagamento('boleto', 10)).not.toHaveProperty('tipo_integracao')
  })
})

describe('nota fiscal: NFS-e e status', () => {
  it('monta a NFS-e Nacional do MEI', () => {
    const n = montarNfse({ empresa: EMPRESA, pedido: PEDIDO, dest: DEST, ambiente: 'producao', agora: new Date('2026-12-26T18:40:00Z') })
    expect(n).toMatchObject({
      codigo_municipio_emissora: 5300108, cnpj_prestador: '11222333000181', codigo_opcao_simples_nacional: '2', cpf_tomador: '52998224725',
      razao_social_tomador: 'Bruna Sousa', codigo_tributacao_nacional_iss: '010101', descricao_servico: 'Criação de artes', valor_servico: 116.5, data_competencia: '2026-12-26',
    })
  })

  it('lê o status da Focus e completa o link do PDF', () => {
    expect(lerNota({ status: 'autorizado', numero: 12, serie: '1', chave_nfe: 'NFe123', caminho_danfe: '/arquivos/x.pdf', caminho_xml_nota_fiscal: '/arquivos/x.xml' }, 'homologacao'))
      .toEqual({ status: 'autorizada', numero: '12', serie: '1', chave: 'NFe123', mensagem: null, danfe_url: 'https://homologacao.focusnfe.com.br/arquivos/x.pdf', xml_url: 'https://homologacao.focusnfe.com.br/arquivos/x.xml' })
    expect(lerNota({ status: 'processando_autorizacao' }, 'producao').status).toBe('processando')
    const e = lerNota({ status: 'erro_autorizacao', mensagem_sefaz: 'Rejeição: NCM inexistente' }, 'producao')
    expect(e).toMatchObject({ status: 'erro', mensagem: 'Rejeição: NCM inexistente' })
    expect(mensagemFocus({ codigo: 'requisicao_invalida', erros: [{ mensagem: 'CNPJ do emitente não autorizado' }] })).toBe('CNPJ do emitente não autorizado')
  })
})

describe('nota fiscal: sugestão de NCM', () => {
  it('tira palavras que não ajudam a busca', () => {
    expect(palavrasDaBusca('Caneca personalizada para café 300ml')).toEqual(['caneca', 'cafe'])
  })
  it('fica com códigos completos e põe na frente o que aparece em mais buscas', () => {
    const r = rankearNcm([
      [{ codigo: '6912.00.00', descricao: 'Louça de mesa' }],
      [{ codigo: '69.12', descricao: 'Capítulo' }, { codigo: '6912.00.00', descricao: 'Louça de mesa' }, { codigo: '0901.21.00', descricao: 'Café torrado' }],
    ])
    expect(r[0]).toEqual({ codigo: '69120000', descricao: 'Louça de mesa' })
    expect(r.map(x => x.codigo)).toEqual(['69120000', '09012100'])
  })
})
