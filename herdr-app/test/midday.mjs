// Import this first in a test whose page says "today": it puts the test in a time zone where it's about noon now, so that two
// hours ago is never yesterday. GitHub's clock is past midnight at 4pm in California, and each push failed there until 6pm.
const ahead = 12 - new Date().getUTCHours();
process.env.TZ = `Etc/GMT${ahead < 0 ? "+" : "-"}${Math.abs(ahead)}`; // Etc's signs are the other way around.
