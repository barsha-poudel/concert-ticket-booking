import type { PaymentSimulation } from '@tickets/shared';

export interface TestCard {
  value: PaymentSimulation;
  number: string;
  result: string;
  color: string;
}

export const lastDigits = (card: TestCard) => card.number.slice(-4);

/** There is no real payment company behind this. Each test card stands for one outcome. */
export const TEST_CARDS: [TestCard, ...TestCard[]] = [
  {
    value: 'success',
    number: '4242 4242 4242 4242',
    result: 'Payment is accepted',
    color: 'bg-ink',
  },
  {
    value: 'decline',
    number: '4000 0000 0000 0002',
    result: 'Card is declined',
    color: 'bg-front',
  },
  {
    value: 'timeout',
    number: '4000 0000 0000 0119',
    result: 'Bank does not answer in time',
    color: 'bg-ga',
  },
];
