# Jetson Device — DSH Plugin

A DeepSeek Harness bundle that registers **14 NVIDIA jetson-device-skills** as first-class agent skills, covering the live-device side of NVIDIA Jetson workflows (complements `dsh-jetson-bsp`, which covers host-side BSP customization and flashing).

## What it provides

| Category | Skills |
|----------|--------|
| Diagnostics | jetson-diagnostic, jetson-print-device-info |
| Memory | jetson-memory-audit, jetson-headless-mode, jetson-inference-mem-tune |
| LLM Serving | jetson-llm-serve, jetson-llm-benchmark, jetson-speculative-decoding |
| Packaging | jetson-package |
| Video Codec | jetson-video-setup, jetson-video-capability, jetson-video-recipe, jetson-video-pipeline, jetson-video-benchmark |

## Workflow

1. **jetson-diagnostic** / **jetson-print-device-info** — capture a live read-only snapshot of the running Jetson
2. **jetson-memory-audit** → **jetson-headless-mode** / **jetson-inference-mem-tune** — measure memory, then reclaim or tune
3. **jetson-package** — pick Jetson-compatible containers, wheels, and runtime images
4. **jetson-llm-serve** → **jetson-llm-benchmark** → **jetson-speculative-decoding** — stand up, measure, and accelerate LLM/VLM serving
5. **jetson-video-setup** → **jetson-video-capability** → **jetson-video-recipe** → **jetson-video-pipeline** → **jetson-video-benchmark** — install, verify, plan, execute, and measure video codec workflows

## How the skills work

Each skill ships as a complete directory (`SKILL.md` + `scripts/` + `references/` + `evals/`). The helper scripts are Bash/Python meant to run **on the Jetson device itself** — connect via SSH and let the agent invoke them; their output is the source of truth. The plugin resolves each skill's `scripts/...` and `references/...` references from the skill's resource-base directory.

## Notes

- The upstream `agents/` directory (Claude Code sub-agent definitions) is not registered as DSH agents; its orchestration logic is preserved inside the skill bodies, which any agent can drive directly.
- Upstream `BENCHMARK.md` and `skill-card.md` files ship alongside each skill for reference.

## License

Apache-2.0 (same as upstream NVIDIA jetson-device-skills). See `LICENSE` and `LICENSE.jetson-device-skills`.

## Upstream

Based on [NVIDIA-AI-IOT/jetson-device-skills](https://github.com/NVIDIA-AI-IOT/jetson-device-skills) (Apache-2.0).