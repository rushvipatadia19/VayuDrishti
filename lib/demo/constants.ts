export const DEMO_RESIDENT_ACCOUNT = {
  id: '00000000-0000-4000-8000-00000000d001',
  name: 'Aditi Sharma',
  email: 'resident@demo.vayudrishti.test',
  password: 'VayuResident@26',
  role: 'resident' as const,
  location: 'Mumbai',
};

export const DEMO_OFFICER_ACCOUNT = {
  id: '00000000-0000-4000-8000-00000000d002',
  name: 'Arjun Mehta',
  email: 'officer@demo.vayudrishti.test',
  password: 'VayuOfficer@26',
  role: 'officer' as const,
  location: 'Mumbai',
};

/** Fictional staff profiles for assignment dropdowns (no public login credentials). */
export const DEMO_EXTRA_STAFF = [
  {
    id: '00000000-0000-4000-8000-00000000d003',
    email: 'kavita.nair@demo.vayudrishti.test',
    displayName: 'Kavita Nair',
    role: 'officer' as const,
  },
  {
    id: '00000000-0000-4000-8000-00000000d004',
    email: 'rohan.kulkarni@demo.vayudrishti.test',
    displayName: 'Rohan Kulkarni',
    role: 'officer' as const,
  },
];

export const DEMO_ACCOUNTS = [DEMO_RESIDENT_ACCOUNT, DEMO_OFFICER_ACCOUNT];

export const DEMO_COOKIE_NAME = 'vayu_demo_session';
