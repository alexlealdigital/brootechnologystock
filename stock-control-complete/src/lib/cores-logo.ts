// Mesmo padrão do Vire Jogo (src/criar/cores.ts).
// Cores sugeridas a partir do logo, calculadas no navegador.
// Amostra a imagem num canvas pequeno, agrupa as cores parecidas e escolhe as
// mais frequentes e bem diferentes entre si. Branco, preto e áreas
// transparentes só contam quando o logo não tem outras cores.

interface Grupo {
  r: number;
  g: number;
  b: number;
  n: number;
}

const LADO = 64;

function hex(r: number, g: number, b: number): string {
  const c = (v: number) =>
    Math.round(Math.max(0, Math.min(255, v)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

const media = (g: Grupo) => [g.r / g.n, g.g / g.n, g.b / g.n] as const;

function distancia(a: Grupo, b: Grupo): number {
  const [r1, g1, b1] = media(a);
  const [r2, g2, b2] = media(b);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

function agrupar(dados: Uint8ClampedArray): { cores: Grupo[]; extremos: Grupo[] } {
  const cores = new Map<number, Grupo>();
  const extremos = new Map<number, Grupo>();
  for (let i = 0; i < dados.length; i += 4) {
    const r = dados[i]!;
    const g = dados[i + 1]!;
    const b = dados[i + 2]!;
    if (dados[i + 3]! < 128) continue; // transparente
    const branco = r >= 232 && g >= 232 && b >= 232;
    const preto = r <= 28 && g <= 28 && b <= 28;
    const chave = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const destino = branco || preto ? extremos : cores;
    const grupo = destino.get(chave);
    if (grupo) {
      grupo.r += r;
      grupo.g += g;
      grupo.b += b;
      grupo.n += 1;
    } else {
      destino.set(chave, { r, g, b, n: 1 });
    }
  }
  const ordenar = (m: Map<number, Grupo>) => [...m.values()].sort((x, y) => y.n - x.n);
  return { cores: ordenar(cores), extremos: ordenar(extremos) };
}

/** Junta grupos vizinhos (a quantização pode partir uma cor em duas). */
function fundir(grupos: Grupo[]): Grupo[] {
  const saida: Grupo[] = [];
  for (const g of grupos) {
    const perto = saida.find((s) => distancia(s, g) < 40);
    if (perto) {
      perto.r += g.r;
      perto.g += g.g;
      perto.b += g.b;
      perto.n += g.n;
    } else {
      saida.push({ ...g });
    }
  }
  return saida.sort((x, y) => y.n - x.n);
}

/** Lê os pixels do logo num canvas pequeno; null se a imagem não puder ser lida. */
function amostrar(img: HTMLImageElement): Uint8ClampedArray | null {
  const canvas = document.createElement('canvas');
  canvas.width = LADO;
  canvas.height = LADO;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) return null;
  const w = img.naturalWidth || LADO;
  const h = img.naturalHeight || LADO;
  const escala = Math.min(LADO / w, LADO / h);
  const dw = Math.max(1, Math.round(w * escala));
  const dh = Math.max(1, Math.round(h * escala));
  try {
    c.drawImage(img, (LADO - dw) / 2, (LADO - dh) / 2, dw, dh);
    return c.getImageData(0, 0, LADO, LADO).data;
  } catch {
    return null;
  }
}

/**
 * Até `maximo` cores do logo (#RRGGBB), da mais frequente para a menos,
 * bem diferentes entre si. Branco e preto só entram quando faltam cores.
 * Lista vazia se não der para ler a imagem.
 */
export function coresSugeridas(img: HTMLImageElement, maximo = 4): string[] {
  const dados = amostrar(img);
  if (!dados) return [];
  const { cores, extremos } = agrupar(dados);
  const candidatas = [...fundir(cores).filter((g) => g.n >= 3), ...fundir(extremos)];
  const escolhidas: Grupo[] = [];
  for (const g of candidatas) {
    if (escolhidas.length >= maximo) break;
    if (escolhidas.every((e) => distancia(e, g) > 60)) escolhidas.push(g);
  }
  return escolhidas.map((g) => {
    const [r, gr, b] = media(g);
    return hex(r, gr, b);
  });
}

/** Tom bem claro de uma cor, usado como cor de fundo da marca. */
export function tomClaro(cor: string): string {
  const n = Number.parseInt(cor.slice(1), 16);
  if (!/^#[0-9A-Fa-f]{6}$/.test(cor) || Number.isNaN(n)) return '#F5F5F5';
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return hex(r + (255 - r) * 0.88, g + (255 - g) * 0.88, b + (255 - b) * 0.88);
}

/** Carrega a logo (URL pública) e devolve as cores sugeridas; [] se não der para ler. */
export function coresDaLogo(url: string, maximo = 4): Promise<string[]> {
  return new Promise(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(coresSugeridas(img, maximo))
    img.onerror = () => resolve([])
    img.src = url
  })
}
