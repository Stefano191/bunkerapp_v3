/** Registration and password reset against the authentication service (all unauthenticated). */
import { Platform } from 'react-native';
import { z } from 'zod';

import { env } from '@/config/env';

import { ApiError, authRequest } from './api';

/** In web development the Metro server forwards these calls (see metro.config.js). */
export const authBaseUrl = () => (Platform.OS === 'web' && __DEV__ ? '' : env.apiUrl);

export type Registration = {
  username: string;
  password: string;
  passwordRepeat: string;
  email: string;
  emailRepeat: string;
  firstName: string;
  lastName: string;
};

/** Translation keys of the problems found; an absent field is valid. */
export type Problems<T> = Partial<Record<keyof T, string>>;

const isEmail = (value: string) => z.email().safeParse(value).success;

function passwordProblems(password: string, repeat: string, namespace: string) {
  const problems: { password?: string; passwordRepeat?: string } = {};
  if (/\s/.test(password)) {
    problems.password = `${namespace}.errors.Password cannot contain spaces`;
  } else if (password.length < 8) {
    problems.password = `${namespace}.errors.Password must be at least 8 characters long`;
  }
  if (password !== repeat) problems.passwordRepeat = `${namespace}.errors.Passwords must match`;
  return problems;
}

export function validateRegistration(values: Registration): Problems<Registration> {
  const problems: Problems<Registration> = passwordProblems(
    values.password,
    values.passwordRepeat,
    'register',
  );
  const username = values.username.trim();
  if (!/^[a-zA-Z0-9-]+$/.test(username)) {
    problems.username = 'register.errors.Username can only contain letters and numbers';
  } else if (username.length < 6) {
    problems.username = 'register.errors.Username must be at least 6 characters long';
  }
  const email = values.email.trim();
  if (!isEmail(email)) problems.email = 'register.errors.Email is invalid';
  if (email !== values.emailRepeat.trim()) {
    problems.emailRepeat = 'register.errors.Emails must match';
  }
  for (const [field, label] of [
    ['firstName', 'First name'],
    ['lastName', 'Last name'],
  ] as const) {
    const name = values[field].trim();
    if (name && !/^[a-zA-Z ]+$/.test(name)) {
      problems[field] = 'register.errors.First and last name can only contain letters';
    } else if (name.length < 2) {
      problems[field] = `register.errors.${label} must be at least 2 characters long`;
    }
  }
  return problems;
}

export const validateNewPassword = (password: string, passwordRepeat: string) =>
  passwordProblems(password, passwordRepeat, 'forgot_password');

/** A refusal by the server; `key` is its translation. */
export class AuthError extends Error {
  constructor(readonly key: string) {
    super(key);
  }
}

const COMMON = ['Internal server error', 'Too many requests', 'Something went wrong'];

const KNOWN = {
  register: [
    ...COMMON,
    'Username is required',
    'Username already exists',
    'Username must be at least 6 characters long',
    'Username can only contain letters and numbers',
    'Username cannot contain spaces',
    'Passwords must match',
    'Password must be at least 8 characters long',
    'Password cannot contain spaces',
    'Email is invalid',
    'Email already exists',
    'Emails must match',
    'First name must be at least 2 characters long',
    'Last name must be at least 2 characters long',
    'First and last name can only contain letters',
  ],
  forgot_password: [
    ...COMMON,
    'Invalid input',
    'Missing values.',
    'Email is invalid',
    'Username is required',
    'Username must be at least 6 characters long',
    'Username can only contain letters and numbers',
    'Username cannot contain spaces',
    'Code is not valid',
  ],
};

async function call(
  namespace: keyof typeof KNOWN,
  path: string,
  body: object,
  fetchImpl: typeof fetch,
): Promise<void> {
  let reason = '';
  // The server explains refusals in the response body, which ApiError does not carry.
  const capture: typeof fetch = async (input, init) => {
    const response = await fetchImpl(input, init);
    if (!response.ok) reason = await response.text().catch(() => '');
    return response;
  };
  try {
    await authRequest(authBaseUrl(), path, body, capture);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status === undefined) throw error;
    const text = reason.trim().replace(/^"|"$/g, '');
    const known =
      error.status === 429
        ? 'Too many requests'
        : KNOWN[namespace].includes(text)
          ? text
          : 'Something went wrong';
    throw new AuthError(`${namespace}.errors.${known}`);
  }
}

export function register(values: Registration, language: string, fetchImpl: typeof fetch = fetch) {
  const body = {
    username: values.username.trim(),
    password: values.password,
    passwordRepeat: values.passwordRepeat,
    email: values.email.trim(),
    emailRepeat: values.emailRepeat.trim(),
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    language: language.slice(0, 2),
  };
  return call('register', 'authenticate/register', body, fetchImpl);
}

/** Asks the server to mail a reset code. */
export function requestResetCode(usernameOrEmail: string, fetchImpl: typeof fetch = fetch) {
  const value = usernameOrEmail.trim();
  const email = isEmail(value);
  return call(
    'forgot_password',
    'authenticate/forgot_password',
    { email: email ? value : '', username: email ? '' : value },
    fetchImpl,
  );
}

export function verifyResetCode(code: string, fetchImpl: typeof fetch = fetch) {
  return call(
    'forgot_password',
    'authenticate/forgot_password/verify_code',
    { code: code.trim() },
    fetchImpl,
  );
}

export function setNewPassword(
  values: { code: string; password: string; passwordRepeat: string },
  fetchImpl: typeof fetch = fetch,
) {
  return call(
    'forgot_password',
    'authenticate/forgot_password/set_new_password',
    { ...values, code: values.code.trim() },
    fetchImpl,
  );
}
