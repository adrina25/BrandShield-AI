# Innodata Harbor Task Factory

This standalone module adds the Innodata AI Hackathon Track 1 workflow beside the existing BrandShield app. It targets the permitted TypeScript repository colinhacks/zod at the verified v4.6.7 release commit b500a2ee95134f81d74da7911d7378dd2853d042.

The generator requests exactly five distinct feature tasks from Gemini, then writes Harbor task folders containing instruction.md, solution/, tests/, environment/Dockerfile, and task.toml. Each task records its upstream repository, full baseline commit, and MIT license.

## Requirements

- Python 3.11 or newer
- Git and Node.js 24
- Nub 0.8.3, used by the pinned Zod baseline
- Harbor 0.25.x
- Docker running
- GEMINI_API_KEY set in the local environment

The key is read only from the environment. Do not put it in this repository or in a generated task.

## Run

    $env:GEMINI_API_KEY = "your-key"
    python task_factory.py generate
    python task_factory.py validate

The generator checks out the pinned commit, runs the baseline install and tests, requests exactly five tasks, and writes them under generated-tasks/. The validator runs each package through Harbor nop and oracle passes. Review every generated instruction, patch, and test before submission. This module does not claim that generation or Harbor validation has already completed.

