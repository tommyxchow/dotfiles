// One set of inputs for the crowded photos, random presses and the Kitchen sink. No Node imports: a panel reads these too.
export const REPO = "internationalpaymentreconciliationservice",
  BRANCH = "fix/reconcileInternationalSettlementStatementsBeforeSendingPaymentNotifications",
  FILE = "InternationalSettlementStatementNotificationPreferencesController",
  NAMES = ["J", "Aleksandra Wiśniewska", "Benachrichtigungseinstellungen", "請求書の確認", "نور الهدى", "🦊 Fox"],
  COUNTS = [0, 1, 2, 1284],
  LINK = `https://example.com/${REPO}/reports/${FILE}/2026/12/statement.pdf`;

export const statementSessions = [
  { name: "internationalsettlementreminders", says: ["working"], line: `Checking ${FILE}.js`, where: REPO },
  ...NAMES.map((title) => ({ title: `✳ ${title}`, says: ["working"], line: "", where: "shop" })),
];

const question = "Which statements go out?",
  choices = [
    "Send only the statements for customers whose payments have all cleared",
    "Include unpaid invoices with a note explaining when the next payment is due",
    "Hold the whole month until the bank confirms the outstanding payments",
    "Ask the account owner to check each statement before it leaves the queue",
    "Send a separate statement for each currency with its own payment instructions",
    "Leave delivery turned off and put the complete batch in the downloads folder",
  ];
export const boardQuestion = `- 47. hq: ${question} (${choices.map((words, i) => `${"abcdef"[i]}${i ? "" : ", pick"}: ${words}`).join(" / ")}).`;

// The last screenshot was moved after the review. The first two are a full-page capture and a timeline.
export const pictures = Array.from({ length: 40 }, (_, i) => ({
  file: `statement-${i + 1}.png`,
  size:
    [
      [200, 4000],
      [4000, 200],
    ][i] ?? (i === 39 ? null : [800, 450]),
}));
export function statements() {
  const columns = [
    "Owner",
    "Due",
    "Paid",
    "Open",
    "Refunds",
    "Credits",
    "Fees",
    "Discounts",
    "Tax",
    "Shipping",
    "Orders",
    "Total",
  ];
  return [
    `# ${FILE}`,
    "Verdict: needs you: pick 47",
    `## 47. ${question}`,
    choices
      .map((words, i) => `- **${"abcdef"[i]}. ${words}.** ${i ? "" : "Recommended: "}See the totals below.`)
      .join("\n"),
    "## December statements",
    `[${LINK}](${LINK})`,
    "- Payments\n  - Transfers\n    - Still waiting on the bank\n  - Refunds\n- Balances",
    `\`\`\`js\nconst report = "${LINK}";\n\`\`\``,
    [
      `| ${columns.join(" | ")} |`,
      `|${"---|".repeat(columns.length)}`,
      ...NAMES.map(
        (name, i) =>
          `| ${name} | ${columns
            .slice(1)
            .map((_, k) => COUNTS[(k + i) % COUNTS.length])
            .join(" | ")} |`,
      ),
    ].join("\n"),
    "## Screenshots",
    ...pictures.map(({ file }, i) => `![Statement ${i + 1}](${file})`),
    "## End of the batch",
    "All accounts checked.\n",
  ].join("\n\n");
}
