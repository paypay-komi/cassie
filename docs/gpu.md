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

## Other workloads

- Ollama runs on its own, so `CASSIE_GPU` does not move it. Pin Ollama with its own `CUDA_VISIBLE_DEVICES` setting.
- The AI-image detector and FFmpeg run on the CPU.

New local GPU workloads should resolve their device with `lib/gpuDevice.js`.
