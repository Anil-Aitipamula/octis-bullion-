/** Indian currency amount → words (Gold Shop storeProfile.numberToWords). */
export function numberToWords(num: number): string {
  if (!Number.isFinite(num) || num === 0) return "Zero Only";
  const a = [
    "",
    "One ",
    "Two ",
    "Three ",
    "Four ",
    "Five ",
    "Six ",
    "Seven ",
    "Eight ",
    "Nine ",
    "Ten ",
    "Eleven ",
    "Twelve ",
    "Thirteen ",
    "Fourteen ",
    "Fifteen ",
    "Sixteen ",
    "Seventeen ",
    "Eighteen ",
    "Nineteen ",
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const inWords = (n: number): string => {
    if (n < 20) return a[n] || "";
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 !== 0 ? " " + a[n % 10] : " ");
    if (n < 1000) {
      return a[Math.floor(n / 100)] + "Hundred " + (n % 100 !== 0 ? "and " + inWords(n % 100) : "");
    }
    return "";
  };

  let result = "";
  let value = Math.round(Math.abs(num));
  if (value >= 10000000) {
    result += inWords(Math.floor(value / 10000000)) + "Crore ";
    value %= 10000000;
  }
  if (value >= 100000) {
    result += inWords(Math.floor(value / 100000)) + "Lakh ";
    value %= 100000;
  }
  if (value >= 1000) {
    result += inWords(Math.floor(value / 1000)) + "Thousand ";
    value %= 1000;
  }
  if (value > 0) result += inWords(value);

  return `${result.trim()} Only`;
}
