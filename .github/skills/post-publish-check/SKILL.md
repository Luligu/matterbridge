---
name: post-publish-check
description: After a publish, verify the published Docker images by checking that Docker and the mdns-reflector container are running, then running every docker:run:hub script from package.json one at a time and checking each container's logs for warnings and errors. v.1.0.0
argument-hint: '[optional subset of docker:run:hub scripts]'
---

Follow the full post-publish instructions in [.agents/skills/post-publish-check/SKILL.md](../../../.agents/skills/post-publish-check/SKILL.md) exactly, including every step, the one-at-a-time rule, and the output requirements.

Apply any subset of scripts or notes I provide on top of those instructions.
