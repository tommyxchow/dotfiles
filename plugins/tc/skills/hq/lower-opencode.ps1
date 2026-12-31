# Puts every OpenCode program on this PC, and all it started, at Below Normal priority, so Tommy's own window goes first. New ones inherit it.
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name
$kids = $all | Group-Object ParentProcessId -AsHashTable
$todo = [Collections.Queue]::new(@($all | Where-Object Name -like 'opencode*' | ForEach-Object ProcessId)); $seen = @{}
while ($todo.Count) { $id = $todo.Dequeue(); if ($seen[$id]) { continue }; $seen[$id] = 1; foreach ($k in @($kids[[uint32]$id])) { if ($k) { $todo.Enqueue($k.ProcessId) } } }
$n = 0; foreach ($id in $seen.Keys) { $p = Get-Process -Id $id -ErrorAction SilentlyContinue; if ($p -and $p.PriorityClass -eq 'Normal') { try { $p.PriorityClass = 'BelowNormal'; $n++ } catch {} } }
"$n lowered of $($seen.Count)"
