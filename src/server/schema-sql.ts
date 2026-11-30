export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS \`users\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`role\` text DEFAULT 'traveler' NOT NULL,
    \`profile\` text NOT NULL,
    \`active_trip_id\` text,
    \`onboarding\` integer DEFAULT 0 NOT NULL,
    \`created_at\` text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS \`sessions\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`user_id\` text NOT NULL,
    \`role\` text NOT NULL,
    \`demo\` integer NOT NULL,
    \`expires\` integer NOT NULL,
    FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade
  )`,
  `CREATE TABLE IF NOT EXISTS \`trips\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`user_id\` text NOT NULL,
    \`data\` text NOT NULL,
    \`version\` integer DEFAULT 1 NOT NULL,
    \`created_at\` text NOT NULL,
    FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade
  )`,
  `CREATE INDEX IF NOT EXISTS \`idx_trips_user\` ON \`trips\` (\`user_id\`)`,
  `CREATE TABLE IF NOT EXISTS \`trip_days\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`trip_id\` text NOT NULL,
    \`number\` integer NOT NULL,
    \`date\` text NOT NULL,
    \`title\` text NOT NULL,
    FOREIGN KEY (\`trip_id\`) REFERENCES \`trips\`(\`id\`) ON UPDATE no action ON DELETE cascade
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS \`idx_trip_days_trip_number\` ON \`trip_days\` (\`trip_id\`,\`number\`)`,
  `CREATE TABLE IF NOT EXISTS \`itinerary_items\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`day_id\` text NOT NULL,
    \`position\` integer NOT NULL,
    \`data\` text NOT NULL,
    FOREIGN KEY (\`day_id\`) REFERENCES \`trip_days\`(\`id\`) ON UPDATE no action ON DELETE cascade
  )`,
  `CREATE INDEX IF NOT EXISTS \`idx_itinerary_day\` ON \`itinerary_items\` (\`day_id\`,\`position\`)`,
  `CREATE TABLE IF NOT EXISTS \`bookings\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`user_id\` text NOT NULL,
    \`trip_id\` text,
    \`order_id\` text,
    \`data\` text NOT NULL,
    FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`trip_id\`) REFERENCES \`trips\`(\`id\`) ON UPDATE no action ON DELETE set null
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS \`bookings_order_id_unique\` ON \`bookings\` (\`order_id\`)`,
  `CREATE INDEX IF NOT EXISTS \`idx_bookings_user\` ON \`bookings\` (\`user_id\`)`,
  `CREATE TABLE IF NOT EXISTS \`expenses\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`user_id\` text NOT NULL,
    \`trip_id\` text,
    \`booking_id\` text,
    \`data\` text NOT NULL,
    FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`trip_id\`) REFERENCES \`trips\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`booking_id\`) REFERENCES \`bookings\`(\`id\`) ON UPDATE no action ON DELETE cascade
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS \`expenses_booking_id_unique\` ON \`expenses\` (\`booking_id\`)`,
  `CREATE INDEX IF NOT EXISTS \`idx_expenses_user_trip\` ON \`expenses\` (\`user_id\`,\`trip_id\`)`,
  `CREATE TABLE IF NOT EXISTS \`businesses\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`user_id\` text NOT NULL,
    \`scope\` text NOT NULL,
    \`data\` text NOT NULL,
    FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade
  )`,
  `CREATE INDEX IF NOT EXISTS \`idx_business_scope\` ON \`businesses\` (\`scope\`)`,
  `CREATE TABLE IF NOT EXISTS \`business_offers\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`business_id\` text NOT NULL,
    \`scope\` text NOT NULL,
    \`data\` text NOT NULL,
    FOREIGN KEY (\`business_id\`) REFERENCES \`businesses\`(\`id\`) ON UPDATE no action ON DELETE cascade
  )`,
  `CREATE INDEX IF NOT EXISTS \`idx_offer_scope\` ON \`business_offers\` (\`scope\`)`,
  `CREATE TABLE IF NOT EXISTS \`records\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`user_id\` text NOT NULL,
    \`kind\` text NOT NULL,
    \`key\` text NOT NULL,
    \`data\` text NOT NULL,
    FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS \`idx_records_owner_kind_key\` ON \`records\` (\`user_id\`,\`kind\`,\`key\`)`,
  `CREATE TABLE IF NOT EXISTS \`payment_orders\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`user_id\` text NOT NULL,
    \`data\` text NOT NULL,
    \`status\` text NOT NULL,
    \`created_at\` text NOT NULL,
    FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade
  )`,
  `CREATE TABLE IF NOT EXISTS \`service_cache\` (
    \`key\` text PRIMARY KEY NOT NULL,
    \`data\` text NOT NULL,
    \`expires\` integer NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS \`rate_limits\` (
    \`key\` text PRIMARY KEY NOT NULL,
    \`count\` integer NOT NULL,
    \`expires\` integer NOT NULL
  )`,
];
