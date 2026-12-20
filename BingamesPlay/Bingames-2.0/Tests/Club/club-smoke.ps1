param([string]$BaseUrl = "http://localhost:5098")
$ErrorActionPreference = "Stop"
function Assert($condition, $message) { if (-not $condition) { throw $message } }
function Post($path, $body) {
    Invoke-RestMethod -Uri "$BaseUrl$path" -Method Post -WebSession $session -ContentType "application/json" -Body ($body | ConvertTo-Json -Depth 7 -Compress)
}
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$guest = Invoke-RestMethod "$BaseUrl/api/club" -WebSession $session
Assert ($null -eq $guest.profile) "Guest must not have a profile"
$name = "ClubTest-" + [Guid]::NewGuid().ToString("N").Substring(0,8)
try {
    Post "/api/club/profile" @{name=$name;avatar="♠"} | Out-Null
    $state = Invoke-RestMethod "$BaseUrl/api/club" -WebSession $session
    Assert ($state.profile.name -eq $name) "Profile persistence failed"
    $quiz = Invoke-RestMethod "$BaseUrl/api/club/challenge/spades" -WebSession $session
    Assert ($quiz.questions.Count -eq 5) "Five questions required"
    Assert ($null -eq $quiz.questions[0].correct) "Answer must not be exposed"
    $result = Post "/api/club/submit" @{day=$quiz.day;kind="spades";answers=@(0,1,2,3,0)}
    Assert ($result.score -ge 0 -and $result.score -le 500) "Invalid score"
    Assert ($result.dashboard.profile.points -eq $result.score) "Points not saved"
    $failed=$false
    try { Post "/api/club/submit" @{day=$quiz.day;kind="spades";answers=@(0,1,2,3,0)} | Out-Null } catch { if ([int]$_.Exception.Response.StatusCode -eq 409) { $failed=$true } else { throw } }
    Assert $failed "Duplicate challenge was allowed"
    $week = $result.dashboard
    if ($result.score -gt 0) { Assert ($week.myRank -ge 1) "Weekly rank was not returned" }
    Write-Host "PASS: profile, server challenge, server scoring, weekly ranking and duplicate prevention."
} finally {
    Invoke-RestMethod "$BaseUrl/api/club/profile" -Method Delete -WebSession $session | Out-Null
}
