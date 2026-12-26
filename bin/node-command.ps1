# Runs the command this file is linked beside, like token-spend.ps1 beside token-spend, since
# PowerShell can't run a script with no extension and opens a "Pick an app" box instead. Not a .cmd
# file, since cmd.exe reads the arguments again: a quoted title with an & in it ran the rest as a command.
# It runs on what its first line names. For run-js that's Bun, with what bin/run-js gives it, since `bash` here can be WSL's.
$command = $MyInvocation.MyCommand.Path -replace '\.ps1$'
$bun = 'bun', '--no-env-file', '--no-install', '--config=NUL', '--tsconfig-override=NUL'
$runs = if ((Split-Path -Leaf $command) -eq 'run-js') { $bun } # That one is Bash's, so what it would start.
elseif ((Get-Content -LiteralPath $command -TotalCount 1) -match 'run-js') { $bun + $command }
else { 'node', $command }
$program, $first = $runs
$first = @($first)
if ($MyInvocation.ExpectingInput) { $input | & $program @first @args } else { & $program @first @args }
exit $LASTEXITCODE
