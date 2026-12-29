import { ChevronDown } from 'lucide-react';

/**
 * Presentation of descriptive module topics only. Keep authorization blockers,
 * primary actions, live balances and approval controls outside this disclosure.
 */
export function OverviewCascade({
  sections,
}: {
  sections: readonly { title: string; detail: string }[];
}) {
  return (
    <section className="overview-cascade" aria-label="Overview topics">
      {sections.map((section, index) => (
        <details key={section.title} open={index === 0}>
          <summary>
            <span>{section.title}</span>
            <ChevronDown size={18} aria-hidden="true" />
          </summary>
          <p>{section.detail}</p>
        </details>
      ))}
    </section>
  );
}
