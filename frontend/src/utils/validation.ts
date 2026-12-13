export const BCRYPT_MAX_PASSWORD_BYTES = 72;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function getUtf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

export interface LoginFormErrors {
  email?: string;
  password?: string;
}

export function validateLoginForm(email: string, password: string): LoginFormErrors {
  const errors: LoginFormErrors = {};
  if (!isValidEmail(email)) {
    errors.email = 'Please enter a valid email address';
  }
  if (password.length === 0) {
    errors.password = 'Password is required';
  }
  return errors;
}

export interface RegisterFormErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

export function validateRegisterForm(
  name: string,
  email: string,
  password: string,
  confirmPassword: string
): RegisterFormErrors {
  const errors: RegisterFormErrors = {};
  const trimmedName = name.trim();

  if (trimmedName.length === 0) {
    errors.name = 'Full name is required';
  } else if (trimmedName.length > 100) {
    errors.name = 'Full name must be 100 characters or fewer';
  }

  if (!isValidEmail(email)) {
    errors.email = 'Please enter a valid email address';
  }

  if (password.length < 8) {
    errors.password = 'Password must be at least 8 characters';
  } else if (getUtf8ByteLength(password) > BCRYPT_MAX_PASSWORD_BYTES) {
    errors.password = 'Password must not exceed 72 bytes';
  }

  if (confirmPassword !== password) {
    errors.confirmPassword = 'Passwords do not match';
  }

  return errors;
}
