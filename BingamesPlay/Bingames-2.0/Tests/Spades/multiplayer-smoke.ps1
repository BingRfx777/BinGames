# Run AFTER starting the application in Visual Studio.
# powershell -ExecutionPolicy Bypass -File Tests/multiplayer-smoke.ps1
param([string]$BaseUrl="http://localhost:5098")
$ErrorActionPreference="Stop"
function Post-Json($Path, $Body, $Token) {
    $headers = @{}
    if ($Token) { $headers["X-Room-Token"]=$Token }
    Invoke-RestMethod -Uri "$BaseUrl/api/rooms$Path" -Method Post -Headers $headers -ContentType "application/json" -Body ($Body | ConvertTo-Json -Compress)
}
function Get-State($Id,$Token) {
    Invoke-RestMethod -Uri "$BaseUrl/api/rooms/$Id/state" -Headers @{"X-Room-Token"=$Token}
}
function Assert($Condition,$Message) { if (-not $Condition) { throw $Message } }
function Get-OpenTables {
    @(Invoke-RestMethod -Uri "$BaseUrl/api/rooms/open")
}
$hostPlayer=Post-Json "/create" @{name="Test Host"} $null
$id=$hostPlayer.code
$guest=$null
$extraPlayers=@()
try {
    $table=@(Get-OpenTables | Where-Object { $_.id -eq $id })
    Assert ($table.Count -eq 1) "Created table must appear in the open list."
    Assert ($table[0].players -eq 1 -and $table[0].capacity -eq 4) "Incorrect table capacity."
    Assert (-not ($table[0].PSObject.Properties.Name -contains "token")) "Open list must not expose session tokens."
    $guest=Post-Json "/$($table[0].id)/join" @{name="Test Guest"} $null
    Assert ($hostPlayer.state.seat -ne $guest.state.seat) "Expected different seats."
    $extraPlayers+=Post-Json "/$id/join" @{name="Third Player"} $null
    $extraPlayers+=Post-Json "/$id/join" @{name="Fourth Player"} $null
    Assert (@(Get-OpenTables | Where-Object { $_.id -eq $id }).Count -eq 0) "Full tables must not appear."
    foreach($extra in $extraPlayers) { $null=Post-Json "/$id/leave" @{} $extra.token }
    $extraPlayers=@()
    Assert (@(Get-OpenTables | Where-Object { $_.id -eq $id }).Count -eq 1) "A waiting table must reopen after seats become available."
    $start=Post-Json "/$id/start" @{} $hostPlayer.token
    Assert (@(Get-OpenTables | Where-Object { $_.id -eq $id }).Count -eq 0) "Started matches must not appear."
    Assert ($start.phase -eq "bid") "Expected bidding."
    Assert ($start.hand.Count -eq 0) "Hand must be hidden before reveal."
    $h=Post-Json "/$id/reveal" @{} $hostPlayer.token
    $g=Post-Json "/$id/reveal" @{} $guest.token
    Assert ($h.hand.Count -eq 13 -and $g.hand.Count -eq 13) "Expected 13 cards per player."
    $unique=@($h.hand.id + $g.hand.id | Select-Object -Unique)
    Assert ($unique.Count -eq 26) "Hands are not disjoint."
    $null=Post-Json "/$id/bid" @{bid=3} $hostPlayer.token
    $null=Post-Json "/$id/bid" @{bid=3} $guest.token
    $deadline=(Get-Date).AddMinutes(4)
    do {
        $h=Get-State $id $hostPlayer.token
        if ($h.phase -eq "play") {
            if ($h.turn -eq $h.seat) {
                Assert ($h.legal.Count -gt 0) "Host has no legal card."
                $null=Post-Json "/$id/play" @{cardId=$h.legal[0]} $hostPlayer.token
            } elseif ($h.turn -eq $guest.state.seat) {
                $g=Get-State $id $guest.token
                if ($g.phase -eq "play" -and $g.turn -eq $g.seat) {
                    Assert ($g.legal.Count -gt 0) "Guest has no legal card."
                    $null=Post-Json "/$id/play" @{cardId=$g.legal[0]} $guest.token
                }
            }
        }
        if ((Get-Date) -gt $deadline) { throw "Timed out waiting for round completion." }
        Start-Sleep -Milliseconds 450
    } while ($h.phase -ne "result")
    $g=Get-State $id $guest.token
    Assert (($h.players.taken | Measure-Object -Sum).Sum -eq 13) "Expected 13 completed tricks."
    Assert (($h.scores -join ",") -eq ($g.scores -join ",")) "Clients have inconsistent scores."
    $next=Post-Json "/$id/next" @{} $hostPlayer.token
    Assert ($next.phase -eq "bid") "Expected another round."
    Write-Host "PASS: directory, join, full/started table filtering, private hands, bids, 13 tricks, shared scores."
} finally {
    foreach($extra in $extraPlayers) { try { $null=Post-Json "/$id/leave" @{} $extra.token } catch {} }
    if($guest) { try { $null=Post-Json "/$id/leave" @{} $guest.token } catch {} }
    try { $null=Post-Json "/$id/leave" @{} $hostPlayer.token } catch {}
}
