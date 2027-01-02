/**
 * Runs the server on India time wherever it is hosted. Dates are kept as
 * midnight in India, but hosts such as Vercel and Docker run on UTC, where that
 * is still the day before: a monthly rule on the 1st slid to the 29th, and
 * budgets, card statements and history split days at 05:30.
 *
 * Node applies a change to TZ straight away. lib/prisma loads this, so it is in
 * place before any code that reads the database works with a date.
 */
process.env.TZ = "Asia/Kolkata";
