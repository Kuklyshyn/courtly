function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  // Opening hours and the day boundaries for availability are local to the facility.
  facilityTimezone: process.env.FACILITY_TIMEZONE ?? 'Europe/Lisbon',
  facilityName: process.env.FACILITY_NAME ?? 'Riverside Racquet Club',
  // How long before the start a user may still cancel.
  cancellationWindowHours: 2,
  // Bookings can be made for today and the next (bookingWindowDays - 1) days. The UI shows the same range.
  bookingWindowDays: 14,
};
