export function validateProfile(name: string, photoURL: string): string {
  if (name.trim().length < 2 || name.trim().length > 120) return 'Enter your name (2–120 characters).';
  if (photoURL.trim()) {
    try {
      const url = new URL(photoURL.trim());
      if (url.protocol !== 'https:' || url.username || url.password || photoURL.trim().length > 2048) return 'Enter a public HTTPS photo URL without embedded credentials.';
    } catch { return 'Enter a valid HTTPS photo URL, or leave it empty.'; }
  }
  return '';
}

export function validatePasswordChange(current: string, next: string, confirm: string): string {
  if (!current) return 'Enter your current password.';
  if (next.length < 8) return 'Use at least 8 characters for your new password.';
  if (current === next) return 'Choose a new password different from your current password.';
  if (next !== confirm) return 'New passwords must match.';
  return '';
}
