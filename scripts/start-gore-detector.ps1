param(
	[string]$LlamaDir = "D:\AI\llama.cpp",
	[string]$Model = "D:\AI\models\shieldgemma-2-4b-it\shieldgemma-2-4b-it-Q4_K_M.gguf",
	[string]$Mmproj = "D:\AI\models\shieldgemma-2-4b-it\mmproj-shieldgemma-2-4b-it-F16.gguf",
	[string]$HostName = "127.0.0.1",
	[int]$Port = 8080,
	[int]$GpuLayers = 99,
	[int]$Context = 4096
)

$ErrorActionPreference = "Stop"
$server = Join-Path $LlamaDir "llama-server.exe"
if (-not (Test-Path -LiteralPath $server)) {
	throw "llama-server.exe not found at $server"
}
if (-not (Test-Path -LiteralPath $Model)) {
	throw "Model not found at $Model"
}
if (-not (Test-Path -LiteralPath $Mmproj)) {
	throw "Multimodal projector not found at $Mmproj"
}

& $server `
	--model $Model `
	--mmproj $Mmproj `
	--host $HostName `
	--port $Port `
	--n-gpu-layers $GpuLayers `
	--ctx-size $Context `
	--alias shieldgemma-2-4b-it
