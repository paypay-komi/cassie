# Choosing a GPU

`CASSIE_GPU` picks the graphics card that Cassie's local GPU workloads run on. Today that is the gore detector (`llama-server` with shieldgemma).

Add it to Cassie's `.env` and restart Cassie:

```
CASSIE_GPU=3060
```

Use any distinctive part of the card's name. Matching ignores case. An exact llama.cpp device id such as `CUDA1` also works. To see the names, run `llama-server --list-devices`.

## What it does

- The model (`--device`) and the vision projector (`MTMD_BACKEND_DEVICE`) both go on the chosen card.
- Cassie logs the resolved device at startup, for example `CASSIE_GPU="3060" resolved to CUDA1 (NVIDIA GeForce RTX 3060)`.
- If the card is missing, the name matches more than one card, or devices cannot be listed, the detector runs on the CPU and Cassie logs why. It never falls back to another GPU.
- When `CASSIE_GPU` is unset or empty, llama.cpp chooses devices as before.

`npm run gore-detector` reads `CASSIE_GPU` from `.env` too. Pass `-Gpu <name>` to `scripts/start-gore-detector.ps1` for a one-off choice.

If a detector was already running before Cassie started, Cassie leaves it alone. Stop it and restart Cassie to apply a new choice.

## Keeping models loaded

When `CASSIE_GPU` is set, Cassie treats that card as dedicated to its AI and keeps models in memory:

- The gore detector stays loaded for as long as Cassie runs.
- Every Ollama request Cassie sends uses `keep_alive: -1`, so the most recently used model stays loaded. When a different model is needed and does not fit, Ollama unloads the idle one. Only one Ollama model is held at a time.
- Before the gore detector starts, Cassie unloads any held Ollama model. The first Ollama request in each shard waits up to a minute for the detector to finish loading, so the detector gets its VRAM first.

Ollama fills the free VRAM first and puts any remaining layers in system RAM. Cassie keeps a model loaded with that spill only while both of these hold:

- At most 6 GiB of the model sits in system RAM. Change this with `CASSIE_GPU_RAM_SPILL_GB`.
- At least 4 GiB of system RAM stays free.

Otherwise the model is unloaded after its reply, and Cassie logs why. On a slow PCIe link, a model that fits fully in the VRAM left after the gore detector responds fastest. On an 8 GB card that is roughly a 3–4B model at 4-bit.

`CASSIE_GPU_KEEP_ALIVE` changes how long models are held, for example `4h`, or `0s` to unload right away. While `CASSIE_GPU` is set, Cassie ignores `OLLAMA_KEEP_ALIVE`.

## Other workloads

- Ollama runs on its own, so `CASSIE_GPU` does not move it. Pin Ollama with its own `CUDA_VISIBLE_DEVICES` setting.
- The AI-image detector and FFmpeg run on the CPU.

New local GPU workloads should resolve their device with `lib/gpuDevice.js`.
