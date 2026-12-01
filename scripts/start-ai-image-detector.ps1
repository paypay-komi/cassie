param(
	[string]$ApiPort = "8091",
	[string]$Model = "onnx-community/SMOGY-Ai-images-detector-ONNX",
	# Accepted for backwards compatibility with the sharder launcher. The
	# ONNX/transformers.js service does not use llama.cpp, GPUs or a model dir.
	[string]$LlamaDir = "",
	[string]$ModelDir = "",
	[string]$EncoderPort = "",
	[string]$GpuLayers = "",
	[switch]$SkipDownload
)

$ErrorActionPreference = "Stop"

$dir = Join-Path $PSScriptRoot "ai-image-detector"
$entry = Join-Path $dir "server.mjs"
if (-not (Test-Path -LiteralPath $entry)) {
	throw "Detector service not found at $entry"
}

$hfModule = Join-Path $dir "node_modules\@huggingface\transformers"
if (-not (Test-Path -LiteralPath $hfModule)) {
	Write-Host "Installing detector dependencies (first run)..."
	Push-Location $dir
	try {
		& npm install --no-audit --no-fund
		if ($LASTEXITCODE -ne 0) { throw "npm install failed in $dir" }
	} finally {
		Pop-Location
	}
}

$env:AI_IMAGE_API_PORT = "$ApiPort"
if ($Model) { $env:AI_IMAGE_LOCAL_MODEL = $Model }

Write-Host "Starting local AI-image detector on http://127.0.0.1:$ApiPort/detect"
Write-Host "Model: $env:AI_IMAGE_LOCAL_MODEL (ONNX / offline)"
Write-Host "Point the bot with AI_IMAGE_DETECTOR_URL=http://127.0.0.1:$ApiPort/detect"

& node $entry
