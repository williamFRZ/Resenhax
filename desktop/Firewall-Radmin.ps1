#Requires -Version 5.1
#Requires -RunAsAdministrator
[CmdletBinding(DefaultParameterSetName='Permitir',SupportsShouldProcess=$true)]
param(
    [Parameter(Mandatory,ParameterSetName='Permitir')]
    [ValidateCount(1,9)]
    [string[]] $Amigos,
    [Parameter(ParameterSetName='Permitir')]
    [Parameter(ParameterSetName='RedeRadmin')]
    [switch] $PortasFixas,
    [Parameter(Mandatory,ParameterSetName='RedeRadmin')]
    [switch] $RedeRadmin,
    [Parameter(Mandatory,ParameterSetName='Remover')]
    [switch] $Remover
)

$ErrorActionPreference = 'Stop'
$names = @('WECallERA.Radmin.App','WECallERA.Radmin.Media','WECallERA.Radmin.Discovery')
function Remove-WeCallRules {
    foreach ($ruleName in $names) {
        if (Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue) {
            Remove-NetFirewallRule -Name $ruleName
        }
    }
}
if ($Remover) {
    if ($PSCmdlet.ShouldProcess('Resenhax', 'Remover as regras do Radmin')) {
        Remove-WeCallRules
    }
    return
}
foreach ($friend in $Amigos) {
    $parsed = $null
    if ($friend -notmatch '^26\.\d{1,3}\.\d{1,3}\.\d{1,3}$' -or
        ![System.Net.IPAddress]::TryParse($friend,[ref]$parsed) -or $parsed.ToString() -ne $friend) {
        throw 'Use apenas os IPv4 26.x.x.x exibidos no Radmin dos amigos.'
    }
}
$nic = @(Get-NetIPAddress -AddressFamily IPv4 | Where-Object {
    $_.InterfaceAlias -match '^Radmin VPN( \d+)?$' -and $_.IPAddress -like '26.*' -and $_.AddressState -eq 'Preferred'
})
if ($nic.Count -ne 1) { throw 'Ligue o Radmin e confira o adaptador Radmin VPN.' }
$app = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'Resenhax.exe')).Path
$media = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'resources\app\bin\livekit-server.exe')).Path
$scope = @{
    Direction = 'Inbound'
    Action = 'Allow'
    Profile = 'Any'
    InterfaceAlias = $nic[0].InterfaceAlias
    LocalAddress = $nic[0].IPAddress
    RemoteAddress = if ($RedeRadmin) { '26.0.0.0/8' } else { $Amigos }
    EdgeTraversalPolicy = 'Block'
}
$appScope = $scope.Clone()
$mediaScope = $scope.Clone()
if (!$PortasFixas) {
    $appScope.Program = $app
    $mediaScope.Program = $media
}
if ($PSCmdlet.ShouldProcess(($scope.RemoteAddress -join ', '), 'Substituir as regras do Resenhax para Radmin')) {
    Remove-WeCallRules
    try {
        New-NetFirewallRule @appScope -Name $names[0] -DisplayName 'Resenhax - Radmin (chat e sinalizacao)' -Protocol TCP -LocalPort 4391,4392 | Out-Null
        New-NetFirewallRule @mediaScope -Name $names[1] -DisplayName 'Resenhax - Radmin (voz e tela)' -Protocol UDP -LocalPort 7882 | Out-Null
        $discoveryScope = $appScope.Clone()
        $discoveryScope.LocalAddress = @($nic[0].IPAddress,'26.255.255.255','239.255.43.93')
        New-NetFirewallRule @discoveryScope -Name $names[2] -DisplayName 'Resenhax - Radmin (descoberta)' -Protocol UDP -LocalPort 4393 | Out-Null
    } catch {
        Remove-WeCallRules
        throw
    }
    Write-Output 'Regras aplicadas aos IPs indicados pela interface do Radmin VPN.'
}
