import type { DiscScenario, DiscTrait } from '../types/toca.ts';
import { PUBLIC_DISC_SCENARIOS } from './publicDiscForm.ts';

/**
 * SEÇÃO 3.3 — GABARITO RÁPIDO (USO EXCLUSIVO DA LIDERANÇA / SERVIDOR).
 * Este módulo NUNCA é importado pela rota pública do candidato (?modo=candidato).
 */
export const DISC_TRAITS: DiscTrait[] = ['D', 'I', 'S', 'C'];

export const DISC_TRAIT_META: Record<
  DiscTrait,
  {
    name: string;
    archetype: string;
    summary: string;
    bestUse: string;
    redFlag: string;
    barClass: string;
    badgeClass: string;
  }
> = {
  D: {
    name: 'Dominância',
    archetype: 'Executor Rápido',
    summary: 'Foco em resultado, decisão ágil e coragem para destravar situações travadas.',
    bestUse: 'Destravar Kanban, mesas novas e eventos.',
    redFlag: 'Atropelar fluxo ou criar regra paralela.',
    barClass: 'bg-urucum',
    badgeClass: 'bg-urucum/25 text-pergaminho border-urucum',
  },
  I: {
    name: 'Influência',
    archetype: 'Comunicador / Anfitrião',
    summary: 'Energia social, entusiasmo e facilidade para conectar pessoas na taverna.',
    bestUse: 'Acampamento, calls, redes e conversão.',
    redFlag: 'Prometer e sumir ou pular checklist.',
    barClass: 'bg-fogueira',
    badgeClass: 'bg-fogueira/20 text-fogueira border-fogueira/60',
  },
  S: {
    name: 'Estabilidade',
    archetype: 'Constante / Acolhedor',
    summary: 'Calma, empatia, cadência confiável e cuidado genuíno com o bem-estar do grupo.',
    bestUse: 'Portaria, atendimento humanizado e proteção da Clareira.',
    redFlag: 'Dificuldade de dizer "não".',
    barClass: 'bg-musgo',
    badgeClass: 'bg-musgo/30 text-pergaminho border-musgo',
  },
  C: {
    name: 'Conformidade',
    archetype: 'Analítico / Preciso',
    summary: 'Atenção aos detalhes, rigor com manuais, segurança e qualidade nas entregas.',
    bestUse: 'Portaria/logs, permissões de mesas e banners.',
    redFlag: 'Travar por perfeccionismo ou soar frio no chat.',
    barClass: 'bg-terracota',
    badgeClass: 'bg-terracota/25 text-pergaminho border-terracota',
  },
};

export function buildScoredDiscScenarios(): DiscScenario[] {
  return PUBLIC_DISC_SCENARIOS.map((scenario) => ({
    id: scenario.id,
    prompt: scenario.prompt,
    options: scenario.options.map((opt) => ({
      ...opt,
      trait: opt.letter,
    })),
  }));
}
