# activity for PowerShell, which can't run a script with no extension. Not a .cmd file, since cmd.exe
# reads the arguments again: a quoted title with an & in it ran the rest as a command.
if ($MyInvocation.ExpectingInput) { $input | & node "$PSScriptRoot/activity" @args } else { & node "$PSScriptRoot/activity" @args }
exit $LASTEXITCODE
