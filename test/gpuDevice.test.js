const test = require("node:test");
const assert = require("node:assert/strict");
const gpu = require("../lib/gpuDevice");

const LISTING = [
	"ggml_cuda_init: found 2 CUDA devices:",
	"  Device 0: NVIDIA GeForce RTX 5080, compute capability 12.0, VMM: yes",
	"Available devices:",
	"  CUDA0: NVIDIA GeForce RTX 5080 (16303 MiB, 15000 MiB free)",
	"  CUDA1: NVIDIA GeForce RTX 3060 (12287 MiB, 11000 MiB free)",
	"  Vulkan0: NVIDIA GeForce RTX 3060 (12287 MiB, 11000 MiB free)",
	"  BLAS: Accelerate (0 MiB, 0 MiB free)",
	"",
].join("\r\n");

const devices = gpu.parseLlamaDevices(LISTING);

test("CASSIE_GPU is empty when unset or blank", () => {
	assert.equal(gpu.configuredGpu({}), "");
	assert.equal(gpu.configuredGpu({ CASSIE_GPU: "  " }), "");
	assert.equal(gpu.configuredGpu({ CASSIE_GPU: " 3060 " }), "3060");
});

test("parses llama.cpp device listings", () => {
	assert.deepEqual(
		devices.map((device) => [device.id, device.name]),
		[
			["CUDA0", "NVIDIA GeForce RTX 5080"],
			["CUDA1", "NVIDIA GeForce RTX 3060"],
			["Vulkan0", "NVIDIA GeForce RTX 3060"],
		],
	);
	assert.deepEqual(gpu.parseLlamaDevices("Available devices:\n  (none)\n"), []);
});

test("resolves a card by partial name, full name or device id", () => {
	assert.equal(gpu.resolveGpu("3060", devices).device.id, "CUDA1");
	assert.equal(gpu.resolveGpu("rtx  3060", devices).device.id, "CUDA1");
	assert.equal(gpu.resolveGpu("NVIDIA GeForce RTX 5080", devices).device.id, "CUDA0");
	assert.equal(gpu.resolveGpu("vulkan0", devices).device.id, "Vulkan0");
});

test("pins the model and mmproj to the chosen GPU", () => {
	const plan = gpu.planLlamaGpu("llama-server.exe", "3060", { list: () => devices });
	assert.equal(plan.mode, "gpu");
	assert.deepEqual(plan.args, ["--device", "CUDA1"]);
	assert.equal(plan.env.MTMD_BACKEND_DEVICE, "CUDA1");
	assert.equal(plan.gpuLayers, null);
	assert.match(plan.message, /CUDA1 \(NVIDIA GeForce RTX 3060\)/);
});

test("falls back to CPU when the GPU is missing, ambiguous or unlisted", () => {
	const cases = [
		gpu.planLlamaGpu("x", "4090", { list: () => devices }),
		gpu.planLlamaGpu("x", "RTX", { list: () => devices }),
		gpu.planLlamaGpu("x", "3060", {
			list: () => {
				throw new Error("boom");
			},
		}),
	];
	for (const plan of cases) {
		assert.equal(plan.mode, "cpu");
		assert.equal(plan.gpuLayers, 0);
		assert.deepEqual(plan.args.slice(0, 3), ["--device", "none", "--no-mmproj-offload"]);
		assert.equal(plan.env.MTMD_BACKEND_DEVICE, "none");
		assert.match(plan.message, /falling back to CPU/);
	}
});

test("a missing llama-server binary falls back to CPU", () => {
	const plan = gpu.planLlamaGpu("/nonexistent/llama-server.exe", "3060");
	assert.equal(plan.mode, "cpu");
});
