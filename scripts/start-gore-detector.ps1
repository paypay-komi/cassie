param(
	[string]$LlamaDir = $env:GORE_LLAMA_DIR,
	[string]$Model = $env:GORE_MODEL,
	[string]$Mmproj = $env:GORE_MMPROJ,
	[string]$HostName = $(if ($env:GORE_DETECTOR_HOST) { $env:GORE_DETECTOR_HOST } else { "127.0.0.1" }),
	[int]$Port = $(if ($env:GORE_DETECTOR_PORT) { [int]$env:GORE_DETECTOR_PORT } else { 8080 }),
	[int]$GpuLayers = $(if ($env:GORE_GPU_LAYERS) { [int]$env:GORE_GPU_LAYERS } else { 99 }),
	[int]$Context = $(if ($env:GORE_CONTEXT) { [int]$env:GORE_CONTEXT } else { 4096 }),
	# Card name for the model and mmproj, such as "3060". See docs/gpu.md.
	[string]$Gpu = $env:CASSIE_GPU
)

$ErrorActionPreference = "Stop"

# Fall back to sensible defaults only if env vars were not provided.
if (-not $LlamaDir) { $LlamaDir = "L:\AI\llama.cpp" }
if (-not $Model) { $Model = "L:\AI\models\shieldgemma-2-4b-it\shieldgemma-2-4b-it-Q4_K_M.gguf" }
if (-not $Mmproj) { $Mmproj = "L:\AI\models\shieldgemma-2-4b-it\mmproj-shieldgemma-2-4b-it-F16.gguf" }

$server = Join-Path $LlamaDir "llama-server.exe"
if (-not (Test-Path -LiteralPath $server)) {
	throw "llama-server.exe not found at $server (set GORE_LLAMA_DIR or install llama.cpp)"
}
if (-not (Test-Path -LiteralPath $Model)) {
	throw "Model not found at $Model (set GORE_MODEL)"
}
if (-not (Test-Path -LiteralPath $Mmproj)) {
	throw "Multimodal projector not found at $Mmproj (set GORE_MMPROJ)"
}

$repoRoot = Split-Path -Parent $PSScriptRoot

# `npm run gore-detector` does not load .env, so read CASSIE_GPU from it here.
$envFile = Join-Path $repoRoot ".env"
if (-not $PSBoundParameters.ContainsKey("Gpu") -and $null -eq $env:CASSIE_GPU -and (Test-Path -LiteralPath $envFile)) {
	foreach ($line in Get-Content -LiteralPath $envFile) {
		if ($line -match '^\s*(?:export\s+)?CASSIE_GPU\s*=\s*(.*)$') {
			$value = $Matches[1].Trim()
			if ($value -match '^["'']([^"'']*)["'']') { $value = $Matches[1] }
			else { $value = ($value -replace '\s+#.*$', '') }
			$Gpu = $value
		}
	}
}

$gpuArgs = @()
if (-not [string]::IsNullOrWhiteSpace($Gpu)) {
	$Gpu = $Gpu.Trim()
	$plan = $null
	try {
		$resolver = Join-Path $repoRoot "lib/gpuDevice.js"
		# Pass the name through the environment so quoting cannot alter it.
		$env:CASSIE_GPU = $Gpu
		$json = & node $resolver $server
		if ($LASTEXITCODE -ne 0) { throw "resolver exited with code $LASTEXITCODE" }
		$plan = ($json -join "`n") | ConvertFrom-Json
		if (-not $plan.device) { throw "resolver returned no device" }
	} catch {
		# Never fall through to the default GPU when a card was requested.
		$plan = [pscustomobject]@{
			message = "CASSIE_GPU=`"$Gpu`" could not be resolved ($($_.Exception.Message)); falling back to CPU."
			args = @("--device", "none", "--no-mmproj-offload")
			env = [pscustomobject]@{ LLAMA_ARG_DEVICE = "none"; MTMD_BACKEND_DEVICE = "none" }
			unsetEnv = @()
			gpuLayers = 0
		}
	}

	Write-Host $plan.message
	foreach ($name in $plan.unsetEnv) {
		[Environment]::SetEnvironmentVariable($name, $null, "Process")
	}
	foreach ($entry in $plan.env.PSObject.Properties) {
		[Environment]::SetEnvironmentVariable($entry.Name, [string]$entry.Value, "Process")
	}
	if ($null -ne $plan.gpuLayers) { $GpuLayers = [int]$plan.gpuLayers }
	$gpuArgs = @($plan.args)
}

& $server `
	--model $Model `
	--mmproj $Mmproj `
	--host $HostName `
	--port $Port `
	--n-gpu-layers $GpuLayers `
	--ctx-size $Context `
	--alias shieldgemma-2-4b-it `
	@gpuArgs
