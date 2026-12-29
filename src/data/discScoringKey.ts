import type { DiscScenario, DiscTrait, OptionLetter } from '../types/toca.ts';
import { PUBLIC_DISC_SCENARIOS } from './publicDiscForm.ts';

/**
 * GABARITO RESTRITO À LIDERANÇA (E FUTURA SUPABASE EDGE FUNCTION / RPC).
 * Este arquivo NUNCA é importado pela rota pública do candidato (?modo=candidato).
 */
export const DISC_TRAITS: DiscTrait[] = ['D', 'I', 'S', 'C'];

export const DISC_SCORING_KEY: Record<number, Record<OptionLetter, DiscTrait>> = {
  1: { A: 'I', B: 'C', C: 'D', D: 'S' },
  2: { A: 'S', B: 'D', C: 'C', D: 'I' },
  3: { A: 'C', B: 'S', C: 'I', D: 'D' },
  4: { A: 'D', B: 'I', C: 'S', D: 'C' },
  5: { A: 'S', B: 'C', C: 'I', D: 'D' },
  6: { A: 'C', B: 'D', C: 'S', D: 'I' },
  7: { A: 'I', B: 'S', C: 'D', D: 'C' },
  8: { A: 'D', B: 'C', C: 'I', D: 'S' },
  9: { A: 'S', B: 'I', C: 'C', D: 'D' },
  10: { A: 'I', B: 'D', C: 'S', D: 'C' },
  11: { A: 'C', B: 'S', C: 'D', D: 'I' },
  12: { A: 'D', B: 'I', C: 'C', D: 'S' },
  13: { A: 'S', B: 'C', C: 'D', D: 'I' },
  14: { A: 'I', B: 'D', C: 'S', D: 'C' },
  15: { A: 'C', B: 'S', C: 'I', D: 'D' },
  16: { A: 'D', B: 'I', C: 'S', D: 'C' },
};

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
    bestUse: 'Destravar Kanban da Guarda, estruturar mesas novas e puxar eventos.',
    redFlag: 'Atropelar o fluxo oficial ou criar processos paralelos sem alinhamento.',
    barClass: 'bg-urucum',
    badgeClass: 'bg-urucum/25 text-pergaminho border-urucum',
  },
  I: {
    name: 'Influência',
    archetype: 'Anfitrião & Comunicador',
    summary: 'Energia social, entusiasmo e facilidade para conectar pessoas na taverna.',
    bestUse: '#acampamento, calls comunitárias, divulgação em redes e conversão.',
    redFlag: 'Prometer além da agenda real, sumir sem avisar ou pular checklists.',
    barClass: 'bg-fogueira',
    badgeClass: 'bg-fogueira/20 text-fogueira border-fogueira/60',
  },
  S: {
    name: 'Estabilidade',
    archetype: 'Constante & Acolhedor',
    summary: 'Calma, empatia, cadência confiável e cuidado genuíno com o bem-estar do grupo.',
    bestUse: '#portaria, atendimento humanizado a novatos e proteção da ala <13.',
    redFlag: 'Dificuldade de dizer "não" ou demorar a escalar problemas sensíveis.',
    barClass: 'bg-musgo',
    badgeClass: 'bg-musgo/30 text-pergaminho border-musgo',
  },
  C: {
    name: 'Conformidade',
    archetype: 'Analítico & Guardião do Padrão',
    summary: 'Atenção aos detalhes, rigor com manuais, segurança e qualidade nas entregas.',
    bestUse: 'Auditoria de logs na Portaria, permissões de mesas e peças do Estúdio Toca.',
    redFlag: 'Travar por perfeccionismo excessivo ou soar frio no atendimento em chat.',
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
      trait: DISC_SCORING_KEY[scenario.id][opt.letter],
    })),
  }));
}
