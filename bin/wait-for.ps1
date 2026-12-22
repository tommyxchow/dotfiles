# wait-for for PowerShell, for the reasons in node-command.ps1. Uses the bash beside git, since a bare
# `bash` on Windows can be WSL's.
$git = Get-Command git.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$bash = '..\bin\bash.exe', '..\..\bin\bash.exe' | ForEach-Object { if ($git) { Join-Path (Split-Path $git.Source) $_ } } |
  Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $bash) { [Console]::Error.WriteLine('wait-for: Git Bash not found beside git'); exit 69 }
& $bash "$PSScriptRoot/wait-for" @args
exit $LASTEXITCODE
