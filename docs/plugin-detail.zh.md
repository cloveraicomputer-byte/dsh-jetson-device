# Jetson Device — DSH 插件

一个 DeepSeek Harness 插件包，将 **14 个 NVIDIA jetson-device-skills** 注册为一等 agent 技能，覆盖 NVIDIA Jetson 的**设备运行时**侧工作流（与 `dsh-jetson-bsp` 互补，后者覆盖主机侧 BSP 定制与烧录）。

## 提供内容

| 分类 | 技能 |
|------|------|
| 诊断 | jetson-diagnostic, jetson-print-device-info |
| 内存 | jetson-memory-audit, jetson-headless-mode, jetson-inference-mem-tune |
| LLM 服务 | jetson-llm-serve, jetson-llm-benchmark, jetson-speculative-decoding |
| 包选择 | jetson-package |
| 视频编解码 | jetson-video-setup, jetson-video-capability, jetson-video-recipe, jetson-video-pipeline, jetson-video-benchmark |

## 工作流

1. **jetson-diagnostic** / **jetson-print-device-info** — 捕获运行中 Jetson 的只读实时快照
2. **jetson-memory-audit** → **jetson-headless-mode** / **jetson-inference-mem-tune** — 测量内存，然后回收或调优
3. **jetson-package** — 选择兼容 Jetson 的容器、wheel 和运行时镜像
4. **jetson-llm-serve** → **jetson-llm-benchmark** → **jetson-speculative-decoding** — 部署、测量、加速 LLM/VLM 服务
5. **jetson-video-setup** → **jetson-video-capability** → **jetson-video-recipe** → **jetson-video-pipeline** → **jetson-video-benchmark** — 安装、验证、规划、执行、测量视频编解码工作流

## 技能如何工作

每个技能都是完整目录（`SKILL.md` + `scripts/` + `references/` + `evals/`）。辅助脚本是设计用于**在 Jetson 设备上运行**的 Bash/Python —— 通过 SSH 连接后让 agent 调用它们，其输出即为事实依据。插件从技能的资源基目录解析每个技能的 `scripts/...` 和 `references/...` 引用。

## 说明

- 上游 `agents/` 目录（Claude Code 子代理定义）未注册为 DSH agent；其编排逻辑保留在技能正文中，任何 agent 都可直接驱动。
- 上游 `BENCHMARK.md` 和 `skill-card.md` 文件随每个技能一起打包，供参考。

## 许可证

Apache-2.0（与上游 NVIDIA jetson-device-skills 相同）。见 `LICENSE` 和 `LICENSE.jetson-device-skills`。

## 上游

基于 [NVIDIA-AI-IOT/jetson-device-skills](https://github.com/NVIDIA-AI-IOT/jetson-device-skills)（Apache-2.0）。