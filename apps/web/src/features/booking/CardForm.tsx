import { MockPayLogo } from './MockPayLogo.tsx';
import { lastDigits, TEST_CARDS, type TestCard } from './testCards.ts';

interface Props {
  card: TestCard;
  onChange: (card: TestCard) => void;
  disabled: boolean;
}

/**
 * Looks like the form a payment company would embed. The fields cannot be edited, so nobody can
 * type a real card number into a demo.
 */
export function CardForm({ card, onChange, disabled }: Props) {
  return (
    <fieldset
      disabled={disabled}
      className="mt-6 overflow-hidden rounded-lg border border-rule bg-white"
    >
      <legend className="sr-only">Pay with a test card</legend>
      <div className="flex items-center justify-between gap-4 border-rule border-b px-4 py-3 sm:px-5">
        <p className="text-lg font-bold">Pay by card</p>
        <MockPayLogo />
      </div>

      <div className="divide-y divide-rule">
        {TEST_CARDS.map((option) => (
          <label
            key={option.value}
            className="flex items-center gap-4 px-4 py-3.5 has-checked:bg-[#fdf0f5] sm:px-5"
          >
            <input
              type="radio"
              name="card"
              value={option.value}
              checked={card.value === option.value}
              onChange={() => onChange(option)}
              className="size-5 shrink-0 accent-brand"
            />
            <CardPicture color={option.color} />
            <span>
              <span className="block font-semibold">Test card ending {lastDigits(option)}</span>
              <span className="text-sm text-mute">{option.result}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-4 border-rule border-t bg-panel px-4 py-5 sm:px-5">
        <Field label="Card number" value={card.number} className="col-span-2" />
        <Field label="Expiry" value="12 / 30" />
        <Field label="Security code" value="123" />
        <p className="col-span-2 text-sm text-mute">
          Test details are filled in for you. This demo never asks for a real card, and no money
          moves.
        </p>
      </div>
    </fieldset>
  );
}

function Field(props: { label: string; value: string; className?: string }) {
  return (
    <label className={props.className}>
      <span className="text-sm font-semibold">{props.label}</span>
      <input
        readOnly
        value={props.value}
        autoComplete="off"
        className="mt-1 h-11 w-full rounded-md border border-[#8a8a94] bg-white px-3 tabular-nums"
      />
    </label>
  );
}

function CardPicture({ color }: { color: string }) {
  return (
    <span aria-hidden="true" className={`relative h-8 w-12 shrink-0 rounded-sm ${color}`}>
      <span className="absolute top-2 left-1.5 h-2 w-2.5 rounded-xs bg-[#e9c46a]" />
      <span className="absolute right-1.5 bottom-1.5 left-1.5 h-0.5 bg-white/60" />
    </span>
  );
}
