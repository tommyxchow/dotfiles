# Claude Code on the second account, whose sign-in is in ~/.claude2. Plain `claude` stays on the main one.
# docs/accounts.md says what the two share. claude2 is the same for Git Bash and macOS. The variables are
# put back afterwards, or plain `claude` in the same window would be on this account too.
$before = $env:CLAUDE_CONFIG_DIR
$asks = $env:CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG
try {
  $env:CLAUDE_CONFIG_DIR = Join-Path $HOME '.claude2'
  # Both accounts are mine, so a conversation the other one began goes on without asking first.
  $env:CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG = '1'
  # PowerShell makes a list of a,b, which Claude Code takes as one word.
  $words = @($args | ForEach-Object { if ($_ -is [array]) { $_ -join ',' } else { $_ } })
  if ($MyInvocation.ExpectingInput) { $input | & claude @words } else { & claude @words }
} finally {
  $env:CLAUDE_CONFIG_DIR = $before
  $env:CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG = $asks
}
exit $LASTEXITCODE
