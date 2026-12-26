// Tipos mínimos para os testes do app importarem a lib do servidor.
type Obj = Record<string, unknown>
export const NOME_HOMOLOGACAO: string
export function cpfValido(v: string): boolean
export function cnpjValido(v: string): boolean
export function limparEmpresa(b: Obj): { dados?: Obj & { cnpj: string; uf: string; regime: number }; erro?: string }
export function empresaParaFocus(d: Obj, o?: { certificado?: string; senha?: string; producao?: boolean }): Obj
export function lerEmpresaFocus(e: unknown): { id?: number | null; token_homologacao?: string | null; token_producao?: string | null; certificado_validade?: string | null }
export function pagamento(forma: string, valor: number): Obj
export function cfopVenda(ufEmitente: string, ufDestino: string, ehEmpresa: boolean): string
export function repartirFrete(valores: number[], frete: number): number[]
export function agoraBrasilia(d?: Date): string
export function montarNfe(a: { empresa: Obj; pedido: Obj; produtos: Record<string, Obj>; dest: Obj; ambiente: string; agora?: Date }): Obj & { items: Obj[]; formas_pagamento: Obj[] }
export function montarNfse(a: { empresa: Obj; pedido: Obj; dest: Obj; descricao?: string; ambiente: string; agora?: Date }): Obj
export function lerNota(d: unknown, ambiente: string): { status: string; numero: string | null; serie: string | null; chave: string | null; mensagem: string | null; danfe_url: string | null; xml_url: string | null }
export function mensagemFocus(d: unknown): string
export function palavrasDaBusca(nome: string): string[]
export function rankearNcm(listas: unknown[][], max?: number): { codigo: string; descricao: string }[]
