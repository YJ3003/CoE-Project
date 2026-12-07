/**
 * Verhoeff Algorithm Checksum Validator
 * Used by UIDAI for Indian Aadhaar number validation and various national ID systems.
 * Detects 100% of single-digit errors and 100% of adjacent transposition errors.
 */

// Dihedral group D5 multiplication table
const D_TABLE: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

// Permutation table
const P_TABLE: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

// Inverse table
const INV_TABLE: number[] = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

/**
 * Validate a numeric string with the Verhoeff checksum.
 */
export function validateVerhoeff(numStr: string): boolean {
  const clean = numStr.replace(/\D/g, '');
  if (!clean || clean.length < 2) {
    return false;
  }

  let c = 0;
  const digits = clean.split('').reverse().map(Number);

  for (let i = 0; i < digits.length; i++) {
    const digit = digits[i];
    if (isNaN(digit)) return false;
    c = D_TABLE[c][P_TABLE[i % 8][digit]];
  }

  return c === 0;
}

/**
 * Calculate the Verhoeff check digit for a string of digits.
 */
export function generateVerhoeffCheckDigit(numStr: string): number {
  const clean = numStr.replace(/\D/g, '');
  let c = 0;
  const digits = clean.split('').reverse().map(Number);

  for (let i = 0; i < digits.length; i++) {
    const digit = digits[i];
    c = D_TABLE[c][P_TABLE[(i + 1) % 8][digit]];
  }

  return INV_TABLE[c];
}
