# For hold-awake.sh: holds Windows awake while the process $By lives and the computer isn't on battery. One
# call holds it until the same thread says otherwise, since a call a minute let the PC sleep on 12/25.
param([int]$By)
# A setup that fails ends this, and hold-awake.sh starts it again, rather than loop holding nothing.
$ErrorActionPreference = 'Stop'
$power = Add-Type -PassThru -Namespace HQ -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
Add-Type -AssemblyName System.Windows.Forms
$held = $null
while (Get-Process -Id $By -ErrorAction SilentlyContinue) {
  $plugged = [System.Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus -ne 'Offline'
  if ($plugged -ne $held) {
    # 0x80000001 keeps the system awake, and 0x80000000 lets go.
    [void]$power::SetThreadExecutionState($(if ($plugged) { 2147483649 } else { 2147483648 }))
    $held = $plugged
  }
  Start-Sleep 5
}
