/**
 * Luhn Algorithm (Mod 10 Checksum)
 * Used worldwide to validate credit card numbers, debit card numbers, and IMEI numbers.
 */

/**
 * Validate a credit card number using the standard Luhn mod-10 algorithm.
 * Ignores any non-digit characters in the input.
 */
export function validateLuhn(rawValue: string): boolean {
  const digits = rawValue.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) {
    return false;
  }

  // Reject strings made entirely of zeroes or identical repeating digits
  if (/^(\d)\1+$/.test(digits)) {
    return false;
  }

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = parseInt(digits.charAt(i), 10);

    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }

    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

export type CardBrand =
  | 'Visa'
  | 'Mastercard'
  | 'American Express'
  | 'Discover'
  | 'RuPay'
  | 'Diners Club'
  | 'JCB'
  | 'Unknown Card';

/**
 * Identify credit card brand based on Issuer Identification Number (IIN / BIN).
 */
export function identifyCardBrand(digits: string): CardBrand {
  const clean = digits.replace(/\D/g, '');

  if (/^4\d{12}(\d{3})?$/.test(clean)) {
    return 'Visa';
  }
  if (/^(5[1-5]\d{4}|222[1-9]\d{2}|22[3-9]\d{3}|2[3-6]\d{4}|27[01]\d{3}|2720\d{2})\d{10}$/.test(clean)) {
    return 'Mastercard';
  }
  if (/^3[47]\d{13}$/.test(clean)) {
    return 'American Express';
  }
  if (/^(6011\d{12}|65\d{14}|64[4-9]\d{13}|622(12[6-9]|1[3-9]\d|[2-8]\d{2}|9[01]\d|92[0-5])\d{10})$/.test(clean)) {
    return 'Discover';
  }
  if (/^(60|65|81|82|508|353|356)\d{10,14}$/.test(clean)) {
    return 'RuPay';
  }
  if (/^3(0[0-5]|[68]\d)\d{11}$/.test(clean)) {
    return 'Diners Club';
  }
  if (/^(?:2131|1800|35\d{3})\d{11}$/.test(clean)) {
    return 'JCB';
  }

  return 'Unknown Card';
}
