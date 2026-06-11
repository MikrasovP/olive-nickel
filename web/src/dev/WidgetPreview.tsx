import { ProductSection } from '../components/ProductSection';
import { FollowUpChips } from '../components/FollowUpChips';
import { FIXTURE_SMALL, FIXTURE_LARGE } from './fixtures';

function SimulatedMessage({ text, children }: { text?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-card border border-border bg-surface p-5">
      <div className="flex gap-2.5">
        <div className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-accent">
          <span className="text-[11px] font-bold text-white">S</span>
        </div>
        <div className="min-w-0 flex-1">
          {text && (
            <p className="prose-chat m-0 mb-1 text-[0.9375rem] leading-relaxed text-text">
              {text}
            </p>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

function Label({ children, error }: { children: React.ReactNode; error?: boolean }) {
  return (
    <div className="mb-3">
      <code
        className={`rounded border border-border bg-surface-subtle px-2 py-0.5 text-[0.8rem] ${
          error ? 'text-[#c0392b]' : 'text-accent'
        }`}
      >
        {children}
      </code>
    </div>
  );
}

export function WidgetPreview() {
  return (
    <div className="min-h-screen bg-bg p-8 font-sans">
      <div className="mx-auto max-w-[900px]">
        {/* Header */}
        <div className="mb-8">
          <div className="mb-3 inline-block rounded-full border border-[#ffd466] bg-[#fff3cd] px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-[#856404]">
            DEV ONLY — Widget Preview
          </div>
          <h1 className="m-0 mb-1.5 font-display text-[1.75rem] font-bold tracking-tight text-text">
            Product Carousel Preview
          </h1>
          <p className="m-0 text-[0.9rem] text-muted">
            Carousel sections rendered with fixture data — small (3 items), large
            (12 items, scrolls), and the loading skeleton.
          </p>
        </div>

        {/* Section: small carousel (3 items) */}
        <section className="mb-10">
          <Label>tool-searchProducts · 3 items</Label>
          <SimulatedMessage text="Here are some great options I found for you:">
            <ProductSection state="output-available" output={FIXTURE_SMALL} />
          </SimulatedMessage>
        </section>

        {/* Section: large carousel (12 items, scrollable) */}
        <section className="mb-10">
          <Label>tool-browseCategory · 12 items (hover to reveal arrows)</Label>
          <SimulatedMessage text="I found a wide range of laptops sorted by price:">
            <ProductSection state="output-available" output={FIXTURE_LARGE} />
          </SimulatedMessage>
        </section>

        {/* Section: follow-up suggestion chips */}
        <section className="mb-10">
          <Label>tool-suggestFollowUps · chips</Label>
          <SimulatedMessage text="The MacBook Pro is a strong pick for performance-heavy work.">
            <FollowUpChips
              suggestions={[
                'Show cheaper alternatives',
                'Compare battery life',
                'What about gaming laptops?',
              ]}
              onSelect={() => undefined}
            />
          </SimulatedMessage>
        </section>

        {/* Section: skeleton */}
        <section className="mb-10">
          <Label>input-streaming (skeleton)</Label>
          <SimulatedMessage>
            <ProductSection state="input-streaming" />
          </SimulatedMessage>
        </section>

        {/* Section: error */}
        <section className="mb-10">
          <Label error>output-error</Label>
          <SimulatedMessage>
            <ProductSection
              state="output-error"
              errorText="Failed to reach product search API."
            />
          </SimulatedMessage>
        </section>

        {/* Back link */}
        <a
          href="/"
          className="inline-flex items-center gap-1.5 text-[0.875rem] font-medium text-accent hover:underline"
        >
          ← Back to app
        </a>
      </div>
    </div>
  );
}
