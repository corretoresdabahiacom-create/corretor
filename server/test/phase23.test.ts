import { describe, it, expect } from 'vitest';
import { renderCard } from '../src/lib/card.js';
import { DEFAULT_BRAND } from '../src/lib/brand.js';

const base = { brand: DEFAULT_BRAND, logo: null, title: 'Corretor de Imóveis', whatsapp: '(75) 99966-0733', email: 'a@b.com', creci: '31.262', url: 'https://x.dev/v/arnaldo-lima', services: DEFAULT_BRAND.services };
const count = (svg: string, s: string) => (svg.match(new RegExp(s, 'g')) ?? []).length;

describe('Fase 23 — cartão sem nome repetido', () => {
  it('imobiliária com o mesmo nome do corretor (sem logomarca) escreve o nome uma única vez', () => {
    for (const layout of ['classico', 'moderno', 'minimal'] as const) {
      const svg = renderCard('front', layout, { ...base, orgName: 'Arnaldo Lima', name: 'Arnaldo', headline: 'imobiliaria' });
      expect(count(svg, '>Arnaldo Lima<')).toBe(1);
      expect(count(svg, '>Arnaldo<')).toBe(0);
      expect(svg).toContain('Corretor de Imóveis');
    }
    const c = renderCard('front', 'moderno', { ...base, orgName: 'Arnaldo Lima', name: 'Arnaldo Lima', headline: 'corretor' });
    expect(count(c, '>Arnaldo Lima<')).toBe(1);
  });
  it('nomes diferentes continuam aparecendo (pessoa e imobiliária)', () => {
    const svg = renderCard('front', 'classico', { ...base, orgName: 'Lima Imóveis', name: 'Arnaldo', headline: 'imobiliaria' });
    expect(svg).toContain('>Lima Imóveis<'); expect(svg).toContain('Arnaldo · Corretor de Imóveis');
  });
});
