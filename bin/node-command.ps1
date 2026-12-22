# Runs the Node command this file is linked beside, like token-spend.ps1 beside token-spend, since
# PowerShell can't run a script with no extension and opens a "Pick an app" box instead. Not a .cmd
# file, since cmd.exe reads the arguments again: a quoted title with an & in it ran the rest as a command.
$command = $MyInvocation.MyCommand.Path -replace '\.ps1$'
if ($MyInvocation.ExpectingInput) { $input | & node $command @args } else { & node $command @args }
exit $LASTEXITCODE
