param(
	[string]$LlamaDir = $env:GORE_LLAMA_DIR,
	[string]$Model = $env:GORE_MODEL,
	[string]$Mmproj = $env:GORE_MMPROJ,
	[string]$HostName = $(if ($env:GORE_DETECTOR_HOST) { $env:GORE_DETECTOR_HOST } else { "127.0.0.1" }),
	[int]$Port = $(if ($env:GORE_DETECTOR_PORT) { [int]$env:GORE_DETECTOR_PORT } else { 8080 }),
	[int]$GpuLayers = $(if ($env:GORE_GPU_LAYERS) { [int]$env:GORE_GPU_LAYERS } else { 99 }),
	[int]$Context = $(if ($env:GORE_CONTEXT) { [int]$env:GORE_CONTEXT } else { 4096 })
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

& $server `
	--model $Model `
	--mmproj $Mmproj `
	--host $HostName `
	--port $Port `
	--n-gpu-layers $GpuLayers `
	--ctx-size $Context `
	--alias shieldgemma-2-4b-it
