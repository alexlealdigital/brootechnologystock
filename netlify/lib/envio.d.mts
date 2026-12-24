// Tipos mínimos para os testes do app importarem a lib do servidor.
export type OpcaoME = { id: number; nome: string; empresa: string; preco: number; prazo: number | null; destaque?: string }
export function opcoesValidas(dados: unknown): OpcaoME[]
export function curarOpcoes(opcoes: OpcaoME[]): (OpcaoME & { destaque: string })[]
export function enderecoValido(a: unknown): { cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string } | null
export function temMedidas(p: Record<string, unknown>): boolean
export type Caixa = { id: string; nome: string; altura_cm: number; largura_cm: number; comprimento_cm: number; peso_caixa_g: number }
export function medidasDoProduto(p: Record<string, unknown>, caixas: Caixa[]): { a: number; l: number; c: number; peso_g: number; caixa_g: number } | null
export function montarVolume(itens: { p: Record<string, unknown>; qtd: number; preco: number }[], caixas?: Caixa[]): {
  pacote: { height: number; width: number; length: number; weight: number } | null
  produtos: Record<string, unknown>[]
  caixa: { id: string; nome: string } | null
  faltaMedida: boolean
}
