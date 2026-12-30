/** Only an explicitly supported internal destination can be used after login. */
export const OFFICER_APPLICATION_PATH = '/apply-officer';
export const OFFICER_APPLICATION_LOGIN = '/login?next=/apply-officer';
export const OFFICER_APPLICATION_SIGNUP = `${OFFICER_APPLICATION_LOGIN}&mode=signup`;

export function isOfficerApplicationIntent(next: string | null): boolean {
  return next === OFFICER_APPLICATION_PATH;
}

export function postLoginDestination(
  role: 'resident' | 'officer' | 'admin',
  portal: 'resident' | 'officer' | 'admin',
  applicationIntent: boolean,
): string | null {
  if (portal === 'admin' && role !== 'admin') return null;
  if (role === 'admin') return '/admin';
  if (applicationIntent || (role === 'resident' && portal === 'officer')) {
    return OFFICER_APPLICATION_PATH;
  }
  return '/overview';
}
