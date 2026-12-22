// Helpers for narration text. The voice reads numbers and acronyms more reliably when they are
// written out, so narration uses these and the screen shows the normal form.

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 0 to 999 999 in words: 75 -> "seventy-five", 1200 -> "one thousand two hundred". */
export function words(n: number): string {
  n = Math.round(n);
  if (n < 0) return "minus " + words(-n);
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : "");
  if (n < 1000) return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + words(n % 100) : "");
  if (n < 1_000_000) return words(Math.floor(n / 1000)) + " thousand" + (n % 1000 ? " " + words(n % 1000) : "");
  throw new Error(`words(): ${n} is too large, round it ("about one million")`);
}

/** A decimal read digit by digit after the point: 2.03 -> "two point zero three". */
export function decimal(value: number, digits = 2): string {
  // Drop trailing zeros of the fraction only: 1.70 -> "1.7", but 10 stays "10".
  const size = Math.abs(value);
  const text = digits > 0 ? size.toFixed(digits).replace(/0+$/, "").replace(/\.$/, "") : size.toFixed(0);
  const [whole, frac] = text.split(".");
  // The sign apart: "-0.5" has a whole part of -0, which would lose it.
  const sign = value < 0 && Number(text) !== 0 ? "minus " : "";
  return sign + words(Number(whole)) + (frac ? " point " + [...frac].map((d) => ONES[Number(d)]).join(" ") : "");
}

/** Milliseconds as spoken seconds: 1674 -> "one point six seven seconds", 1000 -> "one second". */
export function seconds(ms: number, digits = 2): string {
  const spoken = decimal(ms / 1000, digits);
  return spoken + (spoken === "one" ? " second" : " seconds");
}

/** A percentage, rounded: 48.6 -> "forty-nine percent". Pass digits to keep decimals. */
export function percent(value: number, digits = 0): string {
  return (digits ? decimal(value, digits) : words(value)) + " percent";
}

/** "API" -> "A P I". Use for acronyms that the voice reads as a word. */
export function letters(acronym: string): string {
  return [...acronym].join(" ");
}

/** An ID read digit by digit: 43001 -> "four three zero zero one", so people can search for it. */
export function digits(id: string | number): string {
  return [...String(id)].map((c) => (/\d/.test(c) ? ONES[Number(c)] : c)).join(" ").replace(/\s+/g, " ").trim();
}
