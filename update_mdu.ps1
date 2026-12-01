$userPath = [System.Environment]::GetEnvironmentVariable("PATH", "User")
$sysPath = [System.Environment]::GetEnvironmentVariable("PATH", "Machine")
$env:Path = "$userPath;$sysPath;$env:Path"
# Script ETL para processar dados de MDU RS a partir do App JLE (Supabase: imoveis_mdu_rs)
# Executa o processador em Python (com cache de contingencia local) e publica as atualizacoes no GitHub/Vercel.

$PSScriptRoot = Split-Path -Parent -Path $MyInvocation.MyCommand.Definition
$jsPath = "$PSScriptRoot\mdu_data.js"
$geoCachePath = "$PSScriptRoot\mdu_geo_cache.json"
$swPath = "$PSScriptRoot\sw.js"
$gitPath = if (Test-Path "C:\Program Files\Git\cmd\git.exe") { "C:\Program Files\Git\cmd\git.exe" } elseif (Test-Path "$env:LOCALAPPDATA\Programs\Git\cmd\git.exe") { "$env:LOCALAPPDATA\Programs\Git\cmd\git.exe" } else { (Get-Command git -ErrorAction SilentlyContinue).Source }

Write-Output "=========================================================="
Write-Output "Iniciando extracao MDU RS via App JLE (Supabase)..."
Write-Output "=========================================================="

# 1. Executar script de extracao, geocodificacao e compilacao em Python
Write-Output "Executando script de processamento em Python..."
$pythonExe = "C:\Program Files (x86)\Google\Cloud SDK\google-cloud-sdk\platform\bundledpython\python.exe"

if (Test-Path $pythonExe) {
    & $pythonExe "$PSScriptRoot\update_mdu.py"
} else {
    python "$PSScriptRoot\update_mdu.py"
}

if ($LASTEXITCODE -ne 0) {
    Write-Error "Falha ao executar o processamento de MDU em Python."
    Exit 1
}

Write-Output "Processamento de MDU em Python concluido com sucesso!"

# 3. Verificar alterações no git e fazer push para a Vercel
if (Test-Path $gitPath) {
    $gitStatus = & $gitPath status --porcelain "$jsPath"
    if ($null -ne $gitStatus -and $gitStatus.ToString().Trim() -ne "") {
        Write-Output "Novas atualizacoes detectadas nos dados de MDU! Atualizando o cache do Service Worker (sw.js)..."
        if (Test-Path $swPath) {
            try {
                $swContent = [System.IO.File]::ReadAllText($swPath)
                $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
                $swContent = $swContent -replace "// Versao: .*", "// Versao: $timestamp"
                $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
                [System.IO.File]::WriteAllText($swPath, $swContent, $utf8NoBom)
                Write-Output "Cache do Service Worker atualizado para: $timestamp"
            } catch {
                Write-Warning "Nao foi possivel atualizar o sw.js: $($_.Exception.Message)"
            }
        }

        Write-Output "Enviando commits ao GitHub..."
        & $gitPath add "$jsPath" "$swPath" "$geoCachePath"
        & $gitPath commit -m "data(mdu): atualizacao automatica da base MDU RS via App JLE"
        & $gitPath pull --rebase --autostash origin main
        & $gitPath push origin main
        Write-Output "Dados do MDU publicados com sucesso no repositorio remoto!"
        Write-Output "Nota: o re-sincronizacao de e-mails roda 1x/dia via tarefa 'JLE_Telecom_MDU_EmailResync'."
    } else {
        Write-Output "Sem novas alteracoes nos dados do MDU. Nenhuma acao necessaria."
    }
} else {
    Write-Warning "Git executavel nao encontrado em '$gitPath'. Nao foi possivel enviar para o repositorio remoto."
}


Write-Output "=========================================================="
Write-Output "PROCESSO DE ATUALIZACAO DO MDU CONCLUIDO!"
Write-Output "=========================================================="
