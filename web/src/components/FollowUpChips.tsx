interface FollowUpChipsProps {
  suggestions: string[];
  onSelect: (text: string) => void;
}

/**
 * Google-style follow-up suggestion chips. Styled like the empty-state
 * suggestion chips but smaller and quieter, shown at the end of the last
 * assistant message.
 */
export function FollowUpChips({ suggestions, onSelect }: FollowUpChipsProps) {
  if (suggestions.length === 0) return null;

  return (
    <div
      className="animate-fade-in mt-3 flex flex-wrap gap-1.5"
      data-testid="follow-up-chips"
    >
      {suggestions.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onSelect(s)}
          data-testid="follow-up-chip"
          className="rounded-full border border-border bg-surface-subtle px-3 py-1 text-[0.78rem] leading-snug text-muted
                     transition-colors duration-150
                     hover:border-accent hover:bg-accent-light hover:text-accent"
        >
          {s}
        </button>
      ))}
    </div>
  );
}
