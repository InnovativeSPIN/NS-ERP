// Mirrors backend/utils/passwordPolicy.js
export const passwordProblem = (password: string): string | null => {
  if (password.length < 4) return 'Password must be at least 4 characters';
  return null;
};
