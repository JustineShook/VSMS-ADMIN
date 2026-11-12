export function validatePhoneNumber(value: string): string {
  return /^\+[1-9]\d{7,14}$/.test(value.trim())
    ? ''
    : 'Enter an international phone number with country code, such as +639171234567 (8–15 digits, no spaces).';
}

export function validatePhoneCode(value: string): string {
  return /^\d{6}$/.test(value.trim()) ? '' : 'Enter the six-digit verification code.';
}
