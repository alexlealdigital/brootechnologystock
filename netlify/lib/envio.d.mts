// Tipos mínimos para os testes do app importarem a lib do servidor.
export type OpcaoME = { id: number; nome: string; empresa: string; preco: number; prazo: number | null; destaque?: string }
export function opcoesValidas(dados: unknown): OpcaoME[]
export function curarOpcoes(opcoes: OpcaoME[]): (OpcaoME & { destaque: string })[]
export function enderecoValido(a: unknown): { cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string } | null
export function temMedidas(p: Record<string, unknown>): boolean
