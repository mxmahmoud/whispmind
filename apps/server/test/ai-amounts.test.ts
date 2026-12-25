import { expect, it } from "vitest";
import { amountOf, amountsIn, readNumber } from "../src/ai-amounts.js";

const AMOUNTS: [want: number | null, given: unknown, currency?: string][] = [
  [12.5, "12.50"],
  [12.5, "12,50 €"],
  [12.5, "€12.50"],
  [12.5, "12,50\u00a0€"],
  [12, "EUR 12"],
  [12, "12 EUR"],
  [12, "12 eur"],
  [1200, "1.200,00 €"],
  [1200, "1,200.00 EUR"],
  [1200, "1 200 €"],
  [1200, "1\u202f200\u00a0€"],
  [1200, "1\u00a0200 €"],
  [1200, "1.200 €"],
  [1200, "1'200 €"],
  // The lowest one.
  [12, "from 12 €"],
  [12, "ab 12 €"],
  [12, "à partir de 12 euros"],
  [12, "desde 12 €"],
  [12, "12–15 €"],
  [12, "12 to 15 EUR"],
  [12, "12 bis 15 €"],
  [12, "from 12"],
  [12, "12-15 €"],
  // Without cents.
  [12, "12,- €"],
  [12, "12,-"],
  [12, "ab 12,-"],
  [12, "12.– €"],
  [12, "€ 12,–"],
  [12, "12.-- EUR"],
  [1200, "1.200,- €"],
  [12, "12,- bis 15,- €"],
  [20, "20.- Fr.", "CHF"],
  // Free.
  [0, "free"],
  [0, "Eintritt frei"],
  [0, "Kostenlos"],
  [0, "Der Eintritt ist frei"],
  [0, "Eintritt: frei"],
  [0, "Frei"],
  [0, "libre"],
  [0, "libero"],
  [null, "Plätze frei"],
  [null, "frei ab 18 Uhr"],
  [0, "Entrées gratuites"],
  [0, "Entrée : libre"],
  [0, "Billets gratuits"],
  [0, "Entradas gratuitas"],
  [0, "Eventos gratuitos"],
  [0, "Eventi gratuiti"],
  [0, "Ingresso: libero"],
  [0, "Entrée libre"],
  [0, "Gratuit"],
  [0, "gratuito"],
  [0, "Entrada libre"],
  [0, "Ingresso libero"],
  [0, "0 EUR"],
  [0, 0],
  [12, "Free for children, 12 € for adults"],
  [12, "12 € or $14"],
  // Another currency.
  [null, "$12"],
  [null, "12 USD"],
  [null, "CHF 20"],
  [null, "20 Fr."],
  [null, "£8"],
  [20, "20 Fr.", "CHF"],
  [12, "$12", "USD"],
  [12, "$12", "CAD"],
  [300, "300 kr", "SEK"],
  [null, "12 €", "GBP"],
  // No amount.
  [null, "on request"],
  [null, "unknown"],
  [null, ""],
  [null, "sugar-free"],
  [null, "barrierefrei"],
  [null, "3 courses"],
  [null, "-5 €"],
  [null, "Eintritt freitags"],
  [null, "2027-06-12"],
  [null, null],
  [null, true],
  [null, ["12"]],
  [null, Number.NaN],
  // As a model has always given them: a routine may book an expense.
  [8, 8],
  [-5, -5],
  [-5, "-5"],
];

it("reads an amount in the column's currency as people write it, and no other", () => {
  for (const [want, given, currency = "EUR"] of AMOUNTS) expect([given, currency, amountOf(given, currency)]).toEqual([given, currency, want]);
});

it("reads numbers with their thousands and decimals set apart in any way", () => {
  expect(["1.234.567,89", "1,234,567.89", "1 234 567", "0,5", "12.345"].map(readNumber)).toEqual([1234567.89, 1234567.89, 1234567, 0.5, 12345]);
});

it("tells an amount that stands in a text from one that doesn't", () => {
  const texts: [want: boolean, n: number, text: string][] = [
    [true, 12, "Tickets 12 €"],
    [true, 12.5, "Preis: 12,50 Euro"],
    [true, 1200, "nur 1.200 €"],
    [true, -20, "Refund of 20 €"],
    [false, 12, "on 12.06.2027 at 19:30"],
    [false, 15, "Tickets 12 €"],
    [false, 12, "112 seats"],
    [true, 0, "Eintritt frei"],
    [true, 0, "Der Eintritt ist frei."],
    [true, 0, "Eintritt: frei"],
    [true, 0, "Entrées gratuites"],
    [true, 0, "Kinder 0,- €"],
    [true, 12, "Karten 12,- €"],
    [true, 15, "12.–15.– €, 15,-"],
    [true, 0, "Kinder 0 €"],
    [false, 0, "Tickets at the door"],
    [false, 0, "sugar-free, barrierefrei"],
  ];
  for (const [want, n, text] of texts) expect([n, text, amountsIn([text])(n)]).toEqual([n, text, want]);
  expect(amountsIn([])(12)).toBe(false);
  // A long page doesn't hold the server up, whatever it is made of.
  const started = performance.now();
  for (const piece of ["111 ", "1.111", "9", "free ", "1,1,"]) amountsIn([piece.repeat(20_000)])(7);
  expect(performance.now() - started).toBeLessThan(2_000);
});
