export const PASSWORD_MIN_LENGTH = 15;
export const PASSWORD_MAX_LENGTH = 128;
export function passwordProblem(password: string): string | null {
  if (
    Array.from(password).length < PASSWORD_MIN_LENGTH ||
    password.length > PASSWORD_MAX_LENGTH
  )
    return "Use 15-128 characters for your new password.";
  if (/^(.)\1+$/u.test(password) || !password.trim())
    return "Choose a unique password, not a repeated character.";
  if (
    /^(password|qwerty|1234567890|abcdefghij|letmein|welcome)[0-9!@#$%]*$/i.test(
      password,
    )
  )
    return "This password is too predictable. Use a unique passphrase.";
  return null;
}
