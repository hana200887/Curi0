export function registrationError(input: { name: string; email: string; password: string; confirmation: string }): string | null
export function authenticationError(message: unknown): string | null
