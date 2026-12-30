import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface CriticalFailureModalProps {
  taskTitle: string;
  author: string;
  reason: string;
  error: string;
  onAuthorChange: (value: string) => void;
  onReasonChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

/**
 * Modal acessível (role="dialog", aria-modal="true") obrigatório ao mover qualquer card
 * para 💥 Falha Crítica, registrando motivo no histórico de observações com data/hora.
 */
export const CriticalFailureModal: React.FC<CriticalFailureModalProps> = ({
  taskTitle,
  author,
  reason,
  error,
  onAuthorChange,
  onReasonChange,
  onCancel,
  onSubmit,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="critical-failure-modal-title"
    >
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-xs"
        onClick={onCancel}
        aria-hidden="true"
      />
      <form
        onSubmit={onSubmit}
        className="relative z-10 w-full max-w-md toca-card rounded-2xl p-6 space-y-4 border-2 border-urucum shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <span className="p-2 rounded-xl bg-urucum/35 border border-urucum text-fogueira shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <div>
              <h3
                id="critical-failure-modal-title"
                className="font-heading text-base font-extrabold text-pergaminho"
              >
                💥 Registrar Motivo da Falha Crítica
              </h3>
              <p className="text-xs text-fogueira mt-0.5 line-clamp-2">{taskTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancelar movimentação"
            className="p-1 rounded-lg text-pergaminho/70 hover:bg-taverna"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-pergaminho/85 bg-nanquim/70 border border-urucum/55 rounded-xl p-3 leading-relaxed">
          Toda movimentação para <strong>💥 Falha Crítica</strong> exige registrar o motivo no
          histórico de observações com data e hora para rastreabilidade da Guarda Alta.
        </p>

        {error && (
          <p
            role="alert"
            className="text-xs text-pergaminho bg-urucum/40 border border-urucum rounded-lg px-3 py-2"
          >
            {error}
          </p>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="critical-author-input"
            className="block text-[11px] font-semibold uppercase tracking-wider text-pergaminho/80"
          >
            Responsável pelo registro
          </label>
          <input
            id="critical-author-input"
            type="text"
            value={author}
            onChange={(e) => onAuthorChange(e.target.value)}
            className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="critical-reason-textarea"
            className="block text-[11px] font-semibold uppercase tracking-wider text-fogueira"
          >
            Motivo da Falha Crítica / Bloqueio *
          </label>
          <textarea
            id="critical-reason-textarea"
            rows={3}
            autoFocus
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            placeholder="Ex.: Reprovado no Teste de Percepção — faltou validar faixa etária no log ou banner fora da paleta oficial."
            className="w-full rounded-xl bg-nanquim/90 border border-urucum/80 p-3 text-xs text-pergaminho placeholder:text-pergaminho/40 focus:border-fogueira"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 rounded-xl text-xs font-medium bg-nanquim text-pergaminho/80 border border-terracota/40 hover:bg-taverna"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa"
          >
            Confirmar 💥 Falha Crítica
          </button>
        </div>
      </form>
    </div>
  );
};
