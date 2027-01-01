<#
.SYNOPSIS
    Corrige el icono de los archivos asociados a Coope Docs en Windows (Chrome/Edge/Brave).

.DESCRIPTION
    Chromium no implementa `file_handlers.icons` del manifest web: el icono que muestra
    el Explorador para los tipos de archivo asociados a una PWA lo controla el registro
    de Windows. Algunos ProgIds de PWA quedan con `DefaultIcon = ,0` (hoja en blanco).

    Este script busca en HKCU\Software\Classes los ProgIds de PWA cuyo `ApplicationName`
    contiene -AppName, toma el `.ico` que el navegador ya generó (`ApplicationIcon`) y lo
    fija como `DefaultIcon` del ProgId. Después notifica a la Shell para refrescar iconos.

    Es re-ejecutable: si el navegador reinstala/actualiza la PWA y vuelve a dejar el icono
    en blanco, ejecutalo de nuevo. No requiere permisos de administrador (HKCU).

.PARAMETER AppName
    Texto a buscar dentro de `ApplicationName` de los ProgIds de PWA. Por defecto "Coope Docs".

.PARAMETER DryRun
    Muestra qué cambiaría sin escribir en el registro.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\fix-windows-file-icons.ps1 -DryRun
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\fix-windows-file-icons.ps1
#>
[CmdletBinding()]
param(
    [string]$AppName = 'Coope Docs',
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

$escaped = [System.Management.Automation.WildcardPattern]::Escape($AppName)
$pattern = "*$escaped*"
$rows = [System.Collections.Generic.List[object]]::new()
$changed = 0
$wouldChange = 0

$classes = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software\Classes')
if ($null -eq $classes) {
    Write-Error "No se pudo abrir HKCU\Software\Classes."
    exit 1
}

try {
    foreach ($progId in $classes.GetSubKeyNames()) {
        $appKey = $null
        $iconKey = $null
        try {
            $appKey = $classes.OpenSubKey("$progId\Application")
            if ($null -eq $appKey) { continue }

            $applicationName = $appKey.GetValue('ApplicationName')
            if ($applicationName -isnot [string] -or $applicationName -notlike $pattern) { continue }

            $applicationIcon = $appKey.GetValue('ApplicationIcon')
            if ($applicationIcon -isnot [string] -or [string]::IsNullOrWhiteSpace($applicationIcon)) {
                $rows.Add([pscustomobject]@{
                        ProgId  = $progId
                        Estado  = 'Omitido'
                        Detalle = 'ApplicationIcon vacío (¿PWA sin instalar completamente?)'
                    })
                continue
            }

            $iconKeyPath = "Software\Classes\$progId\DefaultIcon"
            $iconKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($iconKeyPath, $true)
            if ($null -eq $iconKey) {
                if ($DryRun) {
                    $wouldChange++
                    $rows.Add([pscustomobject]@{
                            ProgId  = $progId
                            Estado  = 'Se crearía DefaultIcon'
                            Detalle = $applicationIcon
                        })
                    continue
                }
                $iconKey = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($iconKeyPath)
            }

            $current = $iconKey.GetValue('')
            if ($current -eq $applicationIcon) {
                $rows.Add([pscustomobject]@{
                        ProgId  = $progId
                        Estado  = 'OK'
                        Detalle = $applicationIcon
                    })
            }
            elseif ($DryRun) {
                $wouldChange++
                $rows.Add([pscustomobject]@{
                        ProgId  = $progId
                        Estado  = 'Se fijaría (DryRun)'
                        Detalle = "$current -> $applicationIcon"
                    })
            }
            else {
                $iconKey.SetValue('', $applicationIcon, [Microsoft.Win32.RegistryValueKind]::String)
                $changed++
                $rows.Add([pscustomobject]@{
                        ProgId  = $progId
                        Estado  = 'Corregido'
                        Detalle = $applicationIcon
                    })
            }
        }
        finally {
            if ($null -ne $iconKey) { $iconKey.Close() }
            if ($null -ne $appKey) { $appKey.Close() }
        }
    }
}
finally {
    $classes.Close()
}

if ($rows.Count -eq 0) {
    Write-Warning "No se encontraron ProgIds de PWA cuyo ApplicationName contenga '$AppName'. Instalá la PWA en Chrome/Edge/Brave y volvé a intentar."
    exit 0
}

$rows | Format-Table -AutoSize -Wrap

if ($DryRun) {
    Write-Host "DryRun: $wouldChange ProgId(s) se modificarían. Ejecutá sin -DryRun para aplicar." -ForegroundColor Yellow
    exit 0
}

if ($changed -gt 0) {
    if (-not ('CoopeDocs.ShellNotify' -as [type])) {
        Add-Type -Namespace CoopeDocs -Name ShellNotify -MemberDefinition @'
[DllImport("shell32.dll")]
public static extern void SHChangeNotify(uint wEventId, uint uFlags, System.IntPtr dwItem1, System.IntPtr dwItem2);
'@
    }
    # SHCNE_ASSOCCHANGED (0x08000000), SHCNF_IDLIST (0x0000)
    [CoopeDocs.ShellNotify]::SHChangeNotify(0x08000000, 0x0000, [System.IntPtr]::Zero, [System.IntPtr]::Zero)
    Write-Host "Iconos corregidos: $changed. Shell notificada para refrescar." -ForegroundColor Green
}
else {
    Write-Host 'Todos los ProgIds ya tenían el icono correcto.' -ForegroundColor Green
}
